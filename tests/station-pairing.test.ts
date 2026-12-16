import { chromium, expect, type Browser, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import { createApp } from "../apps/api/src/bootstrap";
import { migrate } from "../scripts/migrate";
import { hashPassword } from "../apps/api/src/security";
test(
  "PostgreSQL station pairing: one-use claims, session binding, readiness and timed hand-off without fresh time",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.APP_ORIGIN = "http://localhost:3000";
    process.env.NODE_ENV = "test";
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await migrate(pool);
    await migrate(pool);
    const suffix = randomBytes(5).toString("hex"),
      password = randomBytes(20).toString("hex"),
      admin = randomUUID(),
      examiner = randomUUID();
    await pool.query(
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,'Pairing admin',$3,'EXAM_ADMIN'),($4,$5,'Pairing examiner',$3,'EXAMINER')",
      [
        admin,
        `pair-${suffix}`,
        await hashPassword(password),
        examiner,
        `pair-examiner-${suffix}`,
      ],
    );
    const app = await createApp();
    let browser: Browser | undefined,
      web: ChildProcess | undefined,
      candidatePage: Page | undefined;
    try {
      const server = app.getHttpServer();
      let origin = process.env.APP_ORIGIN;
      const cookie = (r: any) => r.headers["set-cookie"][0].split(";")[0];
      const login = async (username: string) =>
        cookie(
          await request(server)
            .post("/api/auth/login")
            .set("Origin", origin)
            .send({ username, password })
            .expect(200),
        );
      const staff = await login(`pair-${suffix}`),
        other = await login(`pair-examiner-${suffix}`);
      const post = (p: string, b: unknown, c = staff) =>
        request(server)
          .post(`/api/${p}`)
          .set("Origin", origin)
          .set("Cookie", c)
          .send(b);
      const get = (p: string, c = staff) =>
        request(server).get(`/api/${p}`).set("Cookie", c);
      const exam = (
        await post("examinations", {
          title: `Station pairing ${suffix}`,
          programmeCode: "NURSING",
          academicSession: "2026/2027",
          markingMode: "SINGLE",
        }).expect(201)
      ).body;
      await post(`examinations/${exam.id}/examiners`, {
        examinerId: examiner,
      }).expect(201);
      const ids: string[] = [],
        codes: string[] = [],
        sessions: string[] = [],
        devices: string[] = [];
      for (let position = 1; position <= 6; position++) {
        const procedure = position % 2 === 1;
        const s = (
          await post(`examinations/${exam.id}/stations`, {
            position,
            code: `S${position}`,
            name: `Station ${position}`,
            stationType: procedure ? "ASSESSED" : "QUESTION",
            durationSeconds: 600,
            candidateInstructions: "Complete this station",
            examinerInstructions: procedure ? "Observe" : "",
            competencies: "Safety",
            weight: procedure ? 1 : 0,
            criteria: procedure
              ? [
                  {
                    label: "Observed step",
                    kind: "BINARY",
                    maxScore: 1,
                    weight: 1,
                    criticalFail: false,
                    criticalThreshold: 0,
                  },
                ]
              : [],
            mcq: procedure
              ? null
              : {
                  options: [
                    { id: "A", label: "First" },
                    { id: "B", label: "Correct" },
                    { id: "C", label: "Third" },
                    { id: "D", label: "Fourth" },
                  ],
                  correctOptionId: "B",
                  maximumScore: 5,
                },
          }).expect(201)
        ).body;
        if (procedure)
          await post(`stations/${s.id}/examiners`, {
            examinerId: examiner,
          }).expect(201);
        const candidate = (
          await post("candidates", {
            fullName: `Paired candidate ${position}`,
            matricNumber: `PAIR/${suffix}/${position}`,
            programmeCode: "NURSING",
            academicSession: "2026/2027",
            level: "300",
          }).expect(201)
        ).body;
        ids.push(candidate.id);
        await post(`examinations/${exam.id}/candidates`, {
          candidateId: candidate.id,
          examinationNumber: `PAIR-${suffix}-${position}`,
        }).expect(201);
      }
      const planId = randomUUID(),
        path = `examinations/${exam.id}/team-plans/${planId}`;
      const created = (
        await request(server)
          .put(`/api/${path}`)
          .set("Origin", origin)
          .set("Cookie", staff)
          .send({
            version: 0,
            name: "Paired team",
            active: true,
            members: ids.map((candidateId, i) => ({
              candidateId,
              startPosition: i + 1,
            })),
          })
          .expect(200)
      ).body;
      assert.equal(created.require_station_pairing, true);
      const list = async () =>
        (await get(`${path}/station-devices`).expect(200)).body.devices;
      const issue = async (position: number) => {
        const row = (await list()).find((d: any) => d.position === position);
        return (
          await post(`${path}/station-devices/${position}/issue`, {
            version: row?.version ?? 0,
            label: `Laptop ${position}`,
            reason: "Synthetic station inventory verified",
          }).expect(200)
        ).body;
      };
      await request(server).get(`/api/${path}/station-devices`).expect(401);
      await get(`${path}/station-devices`, other).expect(403);
      await post(
        `${path}/station-devices/1/issue`,
        { version: 0, label: "Laptop 1", reason: "Checked" },
        other,
      ).expect(403);
      await post(`${path}/station-devices/7/issue`, {
        version: 0,
        label: "Laptop 7",
        reason: "Checked",
      }).expect(409);
      for (let position = 1; position <= 6; position++) {
        const ticket = await issue(position);
        const claims = await Promise.all([
          post("candidate/station-device/claim", { code: ticket.code }, ""),
          post("candidate/station-device/claim", { code: ticket.code }, ""),
        ]);
        assert.deepEqual(claims.map((r) => r.status).sort(), [200, 401]);
        const claimed = claims.find((r) => r.status === 200)!;
        assert.equal(claimed.body.token, undefined);
        assert.match(claimed.headers["set-cookie"][0], /HttpOnly/);
        assert.match(claimed.headers["set-cookie"][0], /SameSite=Strict/);
        assert.match(claimed.headers["set-cookie"][0], /Path=\/api\/candidate/);
        devices.push(cookie(claimed));
        assert.equal(
          (
            await get("candidate/station-device", devices[position - 1]).expect(
              200,
            )
          ).body.position,
          position,
        );
        const records = JSON.stringify(
          (
            await pool.query("SELECT * FROM station_devices WHERE plan_id=$1", [
              planId,
            ])
          ).rows,
        );
        assert(!records.includes(ticket.code));
        assert(!records.includes(devices[position - 1].split("=")[1]));
      }
      assert.equal((await list()).length, 6);
      assert((await list()).every((d: any) => d.paired && d.active));
      await post(`examinations/${exam.id}/marking/control`, {
        action: "OPEN",
        version: 1,
        operationId: randomUUID(),
        reason: "Ready for paired team",
      }).expect(200);
      const enter = async (i: number, device: string) =>
        post(
          "candidate/login",
          { matricNumber: `PAIR/${suffix}/${i + 1}` },
          device,
        );
      await post(
        "candidate/login",
        { matricNumber: `PAIR/${suffix}/1` },
        "",
      ).expect(403);
      await enter(0, devices[0]).then((r) => assert.equal(r.status, 401)); // Not admitted yet.
      await post(
        "candidate/login",
        { matricNumber: "NOT-REGISTERED" },
        devices[0],
      ).expect(401);
      for (let i = 0; i < 6; i++) {
        codes.push(
          (
            await post(
              `examinations/${exam.id}/candidates/${ids[i]}/admission`,
              {
                version: 0,
                identityVerified: true,
                deviceApproved: true,
                devicePolicy: "MANAGED_ONLY",
                deviceReference: `Laptop ${i + 1}`,
                reason: "Identity and device verified",
              },
            ).expect(200)
          ).body.accessCode,
        );
        await post(
          "candidate/login",
          {
            examinationId: exam.id,
            examinationNumber: `PAIR-${suffix}-${i + 1}`,
            accessCode: codes[i],
          },
          "",
        ).expect(403);
        const signed = await enter(i, devices[i]);
        assert.equal(signed.status, 200);
        assert.match(signed.body.recoveryKey, /^[a-f0-9]{64}$/);
        assert.notEqual(signed.body.recoveryKey, codes[i]);
        sessions.push(cookie(signed));
      }
      // Temporary practice mode accepts matric-only sign-in without a browser cookie,
      // including existing plans whose saved pairing setting is still enabled.
      process.env.BROWSER_PAIRING_REQUIRED = "false";
      try {
        assert.equal(
          (await get("candidate/access-policy", "")).body
            .browserPairingRequired,
          false,
        );
        const free = await post(
          "candidate/login",
          { matricNumber: `PAIR/${suffix}/1` },
          "",
        ).expect(200);
        const currentFree = await get("candidate/attempt", cookie(free)).expect(
          200,
        );
        assert.equal(currentFree.body.stationAccess.required, false);
        assert.equal(currentFree.body.stationAccess.allowed, true);
        assert.match(free.body.recoveryKey, /^[a-f0-9]{64}$/);
        await post(
          "candidate/login",
          { matricNumber: "NOT-REGISTERED" },
          "",
        ).expect(401);
      } finally {
        delete process.env.BROWSER_PAIRING_REQUIRED;
      }
      const rebound = await enter(0, devices[0]);
      assert.equal(rebound.status, 200);
      sessions[0] = cookie(rebound);
      const credentials = (i: number) => `${sessions[i]}; ${devices[i]}`;
      const denied = await enter(0, devices[1]);
      assert.equal(denied.status, 403);
      assert.equal(
        (await get("candidate/attempt", credentials(0)).expect(200)).body
          .stationAccess.allowed,
        true,
      );
      const oldDevice = devices[0],
        oldSession = sessions[0];
      let row = (await list()).find((d: any) => d.position === 1);
      await post(`${path}/station-devices/1/revoke`, {
        version: row.version,
        reason: "Replacing laptop before start",
      }).expect(200);
      const blocked = (
        await get("candidate/attempt", credentials(0)).expect(200)
      ).body;
      assert.equal(blocked.stationAccess.allowed, false);
      assert.equal(blocked.currentStation, null);
      assert.equal(blocked.response, "");
      const ticket = await issue(1);
      const claimed = await post(
        "candidate/station-device/claim",
        { code: ticket.code },
        "",
      ).expect(200);
      devices[0] = cookie(claimed);
      sessions[0] = cookie(await enter(0, devices[0]));
      const old = await get("candidate/attempt", `${oldSession}; ${oldDevice}`);
      assert.equal(old.status, 401);
      const start = {
        version: 1,
        operationId: randomUUID(),
        readyConfirmed: true,
        reason: "All six paired stations and encrypted saving checked",
      };
      // A full-hour pairing is mandatory, not merely a previously prepared attempt.
      await pool.query(
        "UPDATE station_devices SET expires_at=clock_timestamp()+interval '30 seconds',version=version+1 WHERE plan_id=$1 AND position=6",
        [planId],
      );
      await post(`${path}/start`, start).expect(409);
      await pool.query(
        "UPDATE station_devices SET expires_at=clock_timestamp()+interval '12 hours',version=version+1 WHERE plan_id=$1 AND position=6",
        [planId],
      );
      sessions[5] = cookie(await enter(5, devices[5]));
      if (process.env.RUN_BROWSER_TESTS === "1") {
        const browserTicket = await issue(1);
        process.env.APP_ORIGIN = "http://localhost:3100";
        origin = process.env.APP_ORIGIN;
        await app.listen(3101, "127.0.0.1");
        web = spawn(
          process.execPath,
          [
            resolve("node_modules/next/dist/bin/next"),
            "dev",
            "apps/web",
            "--port",
            "3100",
            "--hostname",
            "127.0.0.1",
          ],
          {
            windowsHide: true,
            stdio: "ignore",
            env: {
              ...process.env,
              NODE_ENV: "development",
              CAOSCE_API_ORIGIN: "http://127.0.0.1:3101",
              CAOSCE_BUILD_DIR: ".next-station-pairing-e2e",
              NEXT_TELEMETRY_DISABLED: "1",
            },
          },
        );
        let ready = false;
        for (let n = 0; n < 60; n++) {
          try {
            if ((await fetch("http://localhost:3100/api/health")).ok) {
              ready = true;
              break;
            }
          } catch {}
          await new Promise((r) => setTimeout(r, 1000));
        }
        assert(ready);
        const temp = resolve("work/browser-temp");
        await mkdir(temp, { recursive: true });
        process.env.TEMP = temp;
        process.env.TMP = temp;
        browser = await chromium.launch({
          headless: true,
          ...(process.platform === "win32" ? { channel: "chrome" } : {}),
        });
        const context = await browser.newContext();
        candidatePage = await context.newPage();
        await candidatePage.goto(
          `http://localhost:3100/candidate?exam=${exam.id}`,
        );
        await candidatePage
          .getByText("Pair this station browser", { exact: true })
          .click();
        await candidatePage
          .getByLabel("Station pairing code", { exact: true })
          .fill(browserTicket.code);
        await candidatePage
          .getByRole("button", { name: "Pair station browser", exact: true })
          .click();
        await expect(
          candidatePage.getByRole("heading", {
            name: "Paired station: Station 1",
            exact: true,
          }),
        ).toBeVisible();
        await expect(
          candidatePage.getByLabel("Examination ID", { exact: true }),
        ).toHaveCount(0);
        await expect(
          candidatePage.getByLabel("Examination number", { exact: true }),
        ).toHaveCount(0);
        await expect(
          candidatePage.getByLabel("Private access code", { exact: true }),
        ).toHaveCount(0);
        await expect(
          candidatePage.getByRole("link", { name: /staff/i }),
        ).toHaveCount(0);
        await candidatePage
          .getByLabel("Matric number", { exact: true })
          .fill(`PAIR/${suffix}/1`);
        await candidatePage
          .getByRole("button", { name: "Enter examination", exact: true })
          .click();
        await expect(
          candidatePage.getByText("Encrypted device saving is ready.", {
            exact: true,
          }),
        ).toBeVisible();
        await candidatePage.reload();
        await expect(
          candidatePage.getByRole("button", {
            name: "Unlock saved answers",
            exact: true,
          }),
        ).toBeVisible();
        await candidatePage
          .getByLabel("Matric number", { exact: true })
          .fill(`pair/${suffix}/1`);
        await candidatePage
          .getByRole("button", { name: "Unlock saved answers", exact: true })
          .click();
        await expect(
          candidatePage.getByText("Encrypted device saving is ready.", {
            exact: true,
          }),
        ).toBeVisible();
        const jar = await context.cookies(
          "http://localhost:3100/api/candidate",
        );
        devices[0] = `caosce_station=${jar.find((c) => c.name === "caosce_station")!.value}`;
        sessions[0] = `caosce_candidate=${jar.find((c) => c.name === "caosce_candidate")!.value}`;
      }
      const begun = (await post(`${path}/start`, start).expect(200)).body;
      await post(`${path}/station-devices/1/issue`, {
        version: (await list()).find((d: any) => d.position === 1).version,
        label: "New laptop",
        reason: "Too late",
      }).expect(409);
      const question = (
        await get("candidate/attempt", credentials(1)).expect(200)
      ).body;
      const save = {
        action: "SAVE",
        version: question.version,
        operationId: randomUUID(),
        response: "B",
      };
      await post("candidate/attempt/action", save, credentials(1)).expect(200);
      await pool.query(
        "UPDATE candidate_attempts SET deadline=clock_timestamp()-interval '1 second',version=version+1 WHERE team_plan_id=$1",
        [planId],
      );
      for (let i = 0; i < 6; i++) {
        const view = (
          await get("candidate/attempt", credentials(i)).expect(200)
        ).body;
        assert.equal(view.phase, "RUNNING");
        assert.equal(view.stationAccess.allowed, false);
        assert.equal(view.stationAccess.targetPosition, ((i + 1) % 6) + 1);
        assert.equal(view.currentStation, null);
        assert.equal(view.response, "");
        assert(view.remainingMs > 590000 && view.remainingMs < 600000);
        await post(
          "candidate/attempt/action",
          {
            action: "SAVE",
            version: view.version,
            operationId: randomUUID(),
            response: "B",
          },
          credentials(i),
        ).expect(403);
      }
      if (candidatePage) {
        const handoff = candidatePage.getByRole("region", {
          name: "Station hand-off",
        });
        await expect(
          handoff.getByRole("heading", {
            name: "Move to Station 2",
            exact: true,
          }),
        ).toBeVisible({ timeout: 15000 });
        await expect(
          handoff.getByRole("timer", { name: "Station time remaining" }),
        ).toBeVisible();
        await expect(candidatePage.getByRole("radio")).toHaveCount(0);
        await expect(
          candidatePage.getByLabel("Station response", { exact: true }),
        ).toHaveCount(0);
        await candidatePage.screenshot({
          path: resolve("work/station-pairing-handoff.png"),
          fullPage: true,
        });
        await candidatePage.setViewportSize({ width: 390, height: 844 });
        assert(
          await candidatePage.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        );
        await candidatePage
          .getByRole("button", {
            name: "Sign out for next candidate",
            exact: true,
          })
          .click();
        await expect(
          candidatePage.getByRole("heading", {
            name: "Candidate access",
            exact: true,
          }),
        ).toBeVisible();
      }
      // A committed receipt cannot bypass a later station-browser mismatch.
      await post("candidate/attempt/action", save, credentials(1)).expect(403);
      const before = (
        await pool.query(
          "SELECT deadline FROM candidate_attempts WHERE examination_id=$1 AND candidate_id=$2",
          [exam.id, ids[0]],
        )
      ).rows[0].deadline.toISOString();
      const transferred = await enter(0, devices[1]);
      assert.equal(transferred.status, 200);
      sessions[0] = cookie(transferred);
      const transferredView = (
        await get("candidate/attempt", `${sessions[0]}; ${devices[1]}`).expect(
          200,
        )
      ).body;
      assert.equal(transferredView.stationAccess.allowed, true);
      assert.equal(transferredView.currentStation.actualPosition, 2);
      assert.equal(transferredView.deadline, before);
      assert.equal(
        transferredView.currentStation.mcq.correctOptionId,
        undefined,
      );
      if (browser) {
        const nextContext = await browser.newContext();
        await nextContext.addCookies([
          {
            name: "caosce_station",
            value: devices[1].split("=")[1],
            domain: "localhost",
            path: "/api/candidate",
            httpOnly: true,
            sameSite: "Strict",
          },
        ]);
        const next = await nextContext.newPage();
        await next.goto(`http://localhost:3100/candidate?exam=${exam.id}`);
        await next
          .getByLabel("Matric number", { exact: true })
          .fill(`PAIR/${suffix}/1`);
        await next
          .getByRole("button", { name: "Enter examination", exact: true })
          .click();
        await expect(
          next.getByRole("radio", { name: "Choice B: Correct", exact: true }),
        ).toBeEnabled({ timeout: 15000 });
        const jar = await nextContext.cookies(
          "http://localhost:3100/api/candidate",
        );
        sessions[0] = `caosce_candidate=${jar.find((c) => c.name === "caosce_candidate")!.value}`;
        const resumed = await next.request.get(
          "http://localhost:3100/api/candidate/attempt",
        );
        assert.equal((await resumed.json()).deadline, before);
      }
      await post(
        "candidate/attempt/action",
        {
          action: "SAVE",
          version: transferredView.version,
          operationId: randomUUID(),
          response: "B",
        },
        `${sessions[0]}; ${devices[1]}`,
      ).expect(200);
      assert.equal(
        (
          await pool.query(
            "SELECT s.response FROM candidate_station_attempts s JOIN candidate_attempts a ON a.id=s.attempt_id WHERE a.examination_id=$1 AND a.candidate_id=$2 AND s.position=2",
            [exam.id, ids[0]],
          )
        ).rows[0].response,
        "B",
      );
      assert.equal(
        (
          await pool.query(
            "SELECT started_at FROM team_runs WHERE plan_id=$1",
            [planId],
          )
        ).rows[0].started_at.toISOString(),
        begun.startedAt,
      );
      const deviceTwo = (await list()).find((d: any) => d.position === 2);
      const replacementBody = {
        version: deviceTwo.version,
        label: "Backup station 2",
        reason: "Wired laptop hardware failure verified",
        confirmed: true,
      };
      await post(
        `${path}/station-devices/2/replace`,
        replacementBody,
        other,
      ).expect(403);
      await post(`${path}/station-devices/2/replace`, {
        ...replacementBody,
        confirmed: false,
      }).expect(400);
      const beforeReplacement = (
        await get("candidate/attempt", credentials(0)).expect(200)
      ).body;
      await pool.query(
        "CREATE FUNCTION reject_live_replacement_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='STATION_LIVE_REPLACEMENT_ISSUED' THEN RAISE EXCEPTION 'replacement audit failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER reject_live_replacement_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_live_replacement_audit()",
      );
      try {
        await post(`${path}/station-devices/2/replace`, replacementBody).expect(
          500,
        );
        assert.equal(
          (await get("candidate/attempt", credentials(0)).expect(200)).body
            .deadline,
          beforeReplacement.deadline,
        );
        assert.equal(
          (await list()).find((d: any) => d.position === 2).version,
          deviceTwo.version,
        );
      } finally {
        await pool.query(
          "DROP TRIGGER reject_live_replacement_audit ON audit_events; DROP FUNCTION reject_live_replacement_audit()",
        );
      }
      const replacement = (
        await post(`${path}/station-devices/2/replace`, replacementBody).expect(
          200,
        )
      ).body;
      await post(`${path}/station-devices/2/replace`, replacementBody).expect(
        409,
      );
      assert.equal(
        (await get("candidate/station-device", devices[1]).expect(200)).body
          .paired,
        false,
      );
      await get("candidate/attempt", credentials(0)).expect(401);
      assert(
        new Date(replacement.expiresAt).getTime() <=
          new Date(begun.startedAt).getTime() + 3600000,
      );
      const backupClaim = await post(
        "candidate/station-device/claim",
        { code: replacement.code },
        "",
      ).expect(200);
      await post(
        "candidate/station-device/claim",
        { code: replacement.code },
        "",
      ).expect(401);
      const backupCookie = cookie(backupClaim);
      const backupLogin = await enter(0, backupCookie);
      assert.equal(backupLogin.status, 200);
      const restored = (
        await get(
          "candidate/attempt",
          `${cookie(backupLogin)}; ${backupCookie}`,
        ).expect(200)
      ).body;
      assert.equal(restored.stationAccess.allowed, true);
      assert.equal(restored.currentStation.actualPosition, 2);
      assert.equal(restored.deadline, beforeReplacement.deadline);
      assert.equal(restored.progress.completed, 1);
      assert.equal(restored.response, "B");
      const replacementAudit = (
        await pool.query(
          "SELECT details FROM audit_events WHERE action='STATION_LIVE_REPLACEMENT_ISSUED' AND entity_id=$1",
          [deviceTwo.id],
        )
      ).rows;
      assert.equal(replacementAudit.length, 1);
      assert(replacementAudit[0].details.revokedSessions >= 1);
      assert(!JSON.stringify(replacementAudit).includes(replacement.code));
      await get("candidate/attempt", credentials(1)).expect(401);
      const awaiting = (
        await get("candidate/attempt", credentials(2)).expect(200)
      ).body;
      await post(
        `examinations/${exam.id}/attempts/${awaiting.attemptId}/control`,
        {
          action: "CANCEL",
          version: awaiting.version,
          operationId: randomUUID(),
          reason: "End synthetic paired candidate attempt",
        },
      ).expect(200);
      await get("candidate/attempt", credentials(2)).expect(401);
      assert.equal(
        (
          await pool.query("SELECT phase FROM candidate_attempts WHERE id=$1", [
            awaiting.attemptId,
          ])
        ).rows[0].phase,
        "CANCELLED",
      );
      assert.equal(
        (
          await pool.query(
            "SELECT 1 FROM candidate_sessions WHERE examination_id=$1 AND candidate_id=$2",
            [exam.id, ids[2]],
          )
        ).rowCount,
        0,
      );
      await assert.rejects(
        pool.query("DELETE FROM station_devices WHERE plan_id=$1", [planId]),
        /cannot be deleted/,
      );
    } finally {
      await browser?.close();
      web?.kill();
      await app.close();
      await pool.end();
    }
  },
);
