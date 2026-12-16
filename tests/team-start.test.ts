import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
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
import { attemptCircuitBlockers } from "../apps/api/src/circuit";
const mcq = {
  options: [
    { id: "A", label: "First" },
    { id: "B", label: "Correct" },
    { id: "C", label: "Third" },
    { id: "D", label: "Fourth" },
  ],
  correctOptionId: "B",
  maximumScore: 5,
};
test("Frozen rotations: physical parity and forward visit order apply at all starting offsets", () => {
  for (let start = 1; start <= 6; start++) {
    const rows = Array.from({ length: 6 }, (_, i) => {
      const physical = ((start - 1 + i) % 6) + 1;
      return {
        position: i + 1,
        snapshot: {
          actualPosition: physical,
          stationType: physical % 2 ? "ASSESSED" : "QUESTION",
          durationSeconds: 600,
          mcq: physical % 2 ? null : mcq,
        },
      };
    });
    assert.deepEqual(attemptCircuitBlockers(rows), []);
    const broken = structuredClone(rows);
    [broken[1].snapshot, broken[2].snapshot] = [
      broken[2].snapshot,
      broken[1].snapshot,
    ];
    assert(attemptCircuitBlockers(broken).length);
  }
});
test(
  "PostgreSQL team start: atomic readiness, exact retries, shared deadlines, rotated scoring and no restart",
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
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,'Team start admin',$3,'EXAM_ADMIN'),($4,$5,'Team start examiner',$3,'EXAMINER')",
      [
        admin,
        `start-${suffix}`,
        await hashPassword(password),
        examiner,
        `start-examiner-${suffix}`,
      ],
    );
    const app = await createApp();
    try {
      const server = app.getHttpServer(),
        origin = process.env.APP_ORIGIN;
      const login = async (username: string) =>
        (
          await request(server)
            .post("/api/auth/login")
            .set("Origin", origin)
            .send({ username, password })
            .expect(200)
        ).headers["set-cookie"][0].split(";")[0];
      const staff = await login(`start-${suffix}`),
        other = await login(`start-examiner-${suffix}`);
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
          title: `Coordinated team ${suffix}`,
          programmeCode: "NURSING",
          academicSession: "2026/2027",
          markingMode: "SINGLE",
        }).expect(201)
      ).body;
      await post(`examinations/${exam.id}/examiners`, {
        examinerId: examiner,
      }).expect(201);
      for (let position = 1; position <= 6; position++) {
        const procedure = position % 2 === 1;
        const station = (
          await post(`examinations/${exam.id}/stations`, {
            code: `S${position}`,
            name: `Station ${position}`,
            position,
            stationType: procedure ? "ASSESSED" : "QUESTION",
            durationSeconds: 600,
            candidateInstructions: "Perform or answer this station",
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
            mcq: procedure ? null : mcq,
          }).expect(201)
        ).body;
        if (procedure)
          await post(`stations/${station.id}/examiners`, {
            examinerId: examiner,
          }).expect(201);
      }
      const ids: string[] = [],
        cookies: string[] = [],
        codes: string[] = [];
      for (let i = 0; i < 6; i++) {
        const c = (
          await post("candidates", {
            fullName: `Team start candidate ${i}`,
            matricNumber: `START/${suffix}/${i}`,
            programmeCode: "NURSING",
            academicSession: "2026/2027",
            level: "300",
          }).expect(201)
        ).body;
        ids.push(c.id);
        await post(`examinations/${exam.id}/candidates`, {
          candidateId: c.id,
          examinationNumber: `START-${suffix}-${i}`,
        }).expect(201);
      }
      const planId = randomUUID(),
        path = `examinations/${exam.id}/team-plans`,
        body = {
          version: 0,
          name: "Coordinated team",
          requireStationPairing: false,
          active: true,
          members: ids.map((candidateId, i) => ({
            candidateId,
            startPosition: i + 1,
          })),
        };
      await request(server)
        .put(`/api/${path}/${planId}`)
        .set("Origin", origin)
        .set("Cookie", staff)
        .send(body)
        .expect(200);
      let start = {
        version: 1,
        operationId: randomUUID(),
        readyConfirmed: true,
        reason: "Six candidates and devices checked",
      };
      await post(`${path}/${planId}/start`, start).expect(409);
      await post(`examinations/${exam.id}/marking/control`, {
        action: "OPEN",
        version: 1,
        operationId: randomUUID(),
        reason: "Ready to admit team",
      }).expect(200);
      for (let i = 0; i < 6; i++) {
        const admission = (
          await post(`examinations/${exam.id}/candidates/${ids[i]}/admission`, {
            version: 0,
            identityVerified: true,
            deviceApproved: true,
            devicePolicy: "MANAGED_ONLY",
            deviceReference: `Wired station ${i + 1}`,
            reason: "Identity and device checked",
          }).expect(200)
        ).body;
        codes.push(admission.accessCode);
        if (i < 5) {
          const r = await post("candidate/login", {
            examinationId: exam.id,
            examinationNumber: `START-${suffix}-${i}`,
            accessCode: codes[i],
          }).expect(200);
          cookies.push(r.headers["set-cookie"][0].split(";")[0]);
        }
      }
      await post(`${path}/${planId}/start`, start).expect(409);
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM candidate_attempts WHERE examination_id=$1 AND phase='RUNNING'",
            [exam.id],
          )
        ).rows[0].n,
        0,
      );
      const last = await post("candidate/login", {
        examinationId: exam.id,
        examinationNumber: `START-${suffix}-5`,
        accessCode: codes[5],
      }).expect(200);
      cookies.push(last.headers["set-cookie"][0].split(";")[0]);
      for (let i = 0; i < 6; i++) {
        const view = (await get("candidate/attempt", cookies[i]).expect(200))
          .body;
        assert.equal(view.teamPlanId, planId);
        assert.equal(view.phase, "READY");
        assert.equal(view.currentStation.actualPosition, i + 1);
        assert.equal(view.movement.visits[0].position, i + 1);
        assert.equal(view.movement.visits[1].position, ((i + 1) % 6) + 1);
        assert.equal(view.currentStation.candidateInstructions, undefined);
        assert.equal(view.currentStation.mcq, undefined);
        await post(
          "candidate/attempt/action",
          { action: "START", version: view.version, operationId: randomUUID() },
          cookies[i],
        ).expect(409);
      }
      await post(`${path}/${planId}/start`, start, other).expect(403);
      await post(`${path}/${planId}/start`, {
        ...start,
        readyConfirmed: false,
      }).expect(400);
      await post(`${path}/${planId}/start`, { ...start, version: 99 }).expect(
        409,
      );
      await pool.query(
        "UPDATE candidate_sessions SET expires_at=now()+interval '30 seconds' WHERE examination_id=$1 AND candidate_id=$2",
        [exam.id, ids[0]],
      );
      await post(`${path}/${planId}/start`, start).expect(409);
      await pool.query(
        "UPDATE candidate_sessions SET expires_at=now()+interval '2 hours' WHERE examination_id=$1",
        [exam.id],
      );
      await pool.query(
        "CREATE FUNCTION team_start_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='TEAM_STARTED' THEN RAISE EXCEPTION 'team start audit rollback'; END IF; RETURN NEW; END $$",
      );
      await pool.query(
        "CREATE TRIGGER team_start_audit_failure BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION team_start_audit_failure()",
      );
      try {
        await post(`${path}/${planId}/start`, start).expect(500);
        assert.equal(
          (
            await pool.query(
              "SELECT count(*)::int AS n FROM candidate_attempts WHERE team_plan_id=$1 AND phase='READY'",
              [planId],
            )
          ).rows[0].n,
          6,
        );
        assert.equal(
          (
            await pool.query("SELECT 1 FROM team_runs WHERE plan_id=$1", [
              planId,
            ])
          ).rowCount,
          0,
        );
      } finally {
        await pool.query(
          "DROP TRIGGER team_start_audit_failure ON audit_events",
        );
        await pool.query("DROP FUNCTION team_start_audit_failure()");
      }
      if (process.env.RUN_BROWSER_TESTS === "1") {
        process.env.APP_ORIGIN = "http://localhost:3100";
        await app.listen(3101, "127.0.0.1");
        const web = spawn(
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
              CAOSCE_BUILD_DIR: ".next-team-start-e2e",
              NEXT_TELEMETRY_DISABLED: "1",
            },
          },
        );
        let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
        try {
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
          const candidateContext = await browser.newContext(),
            candidatePage = await candidateContext.newPage();
          // Preserve coverage of existing non-paired team sessions; new entry
          // is covered with matric-only sign-in in station-pairing.test.ts.
          const signedIn = await candidateContext.request.post(
            "http://localhost:3100/api/candidate/login",
            {
              headers: { Origin: "http://localhost:3100" },
              data: {
                examinationId: exam.id,
                examinationNumber: `START-${suffix}-0`,
                accessCode: codes[0],
              },
            },
          );
          assert.equal(signedIn.status(), 200);
          await candidatePage.goto("http://localhost:3100/candidate");
          await candidatePage
            .getByLabel("Recovery private access code", { exact: true })
            .fill(codes[0]);
          await candidatePage
            .getByRole("button", { name: "Unlock saved answers", exact: true })
            .click();
          await expect(
            candidatePage.getByText("Your team is waiting", { exact: false }),
          ).toBeVisible();
          await expect(
            candidatePage.getByRole("button", {
              name: "Start station",
              exact: true,
            }),
          ).toHaveCount(0);
          await expect(
            candidatePage.getByText("Encrypted device saving is ready.", {
              exact: true,
            }),
          ).toBeVisible();
          const cookie = (
            await candidateContext.cookies(
              "http://localhost:3100/api/candidate",
            )
          ).find((c) => c.name === "caosce_candidate");
          assert(cookie);
          cookies[0] = `caosce_candidate=${cookie.value}`;
          const adminContext = await browser.newContext(),
            page = await adminContext.newPage();
          await page.goto("http://localhost:3100");
          await page
            .getByLabel("Username", { exact: true })
            .fill(`start-${suffix}`);
          await page.getByLabel("Password", { exact: true }).fill(password);
          await page
            .getByRole("button", { name: "Sign in securely", exact: true })
            .click();
          await page
            .getByRole("button", { name: "Delivery", exact: true })
            .click();
          await page
            .getByLabel("Examination for delivery", { exact: true })
            .selectOption(exam.id);
          let lost = false;
          await page.route("**/team-plans/*/start", async (route) => {
            if (!lost) {
              lost = true;
              start = route.request().postDataJSON();
              const committed = await route.fetch();
              assert.equal(committed.status(), 200);
              await route.abort("failed");
            } else await route.continue();
          });
          page.once("dialog", (d) => d.accept());
          await page
            .getByRole("button", { name: "Start team together", exact: true })
            .click();
          await expect(
            page.getByRole("button", {
              name: "Retry original team start",
              exact: true,
            }),
          ).toBeEnabled();
          await page
            .getByRole("button", {
              name: "Retry original team start",
              exact: true,
            })
            .click();
          await expect(
            page.getByText("All six candidates started together.", {
              exact: false,
            }),
          ).toBeVisible();
          assert(lost);
          await expect(
            page.getByText(/RUNNING.*Device: Wired station/),
          ).toHaveCount(6);
          await expect(
            candidatePage.getByRole("timer", {
              name: "Station time remaining",
            }),
          ).toBeVisible({ timeout: 15000 });
          await page.screenshot({
            path: resolve("work/team-start-browser.png"),
            fullPage: true,
          });
        } finally {
          await browser?.close();
          web.kill();
          process.env.APP_ORIGIN = origin;
        }
      }
      const results = await Promise.all([
        post(`${path}/${planId}/start`, start).expect(200),
        post(`${path}/${planId}/start`, start).expect(200),
      ]);
      assert.deepEqual(results[0].body, results[1].body);
      const begun = results[0].body;
      assert.equal(
        new Date(begun.firstDeadline).getTime() -
          new Date(begun.startedAt).getTime(),
        600000,
      );
      const attempts = (
        await pool.query(
          "SELECT * FROM candidate_attempts WHERE team_plan_id=$1 ORDER BY candidate_id",
          [planId],
        )
      ).rows;
      assert.equal(attempts.length, 6);
      assert(
        attempts.every(
          (a) =>
            a.phase === "RUNNING" &&
            a.version === 2 &&
            a.deadline.toISOString() === begun.firstDeadline,
        ),
      );
      await post(`${path}/${planId}/start`, {
        ...start,
        operationId: randomUUID(),
      }).expect(409);
      for (let i = 0; i < 6; i++) {
        const view = (await get("candidate/attempt", cookies[i]).expect(200))
          .body;
        assert.equal(view.currentStation.actualPosition, i + 1);
        assert.equal(view.currentStation.mcq?.correctOptionId, undefined);
        if (i % 2 === 1)
          await post(
            "candidate/attempt/action",
            {
              action: "SAVE",
              version: view.version,
              operationId: randomUUID(),
              response: "B",
            },
            cookies[i],
          ).expect(200);
      }
      // Move the shared first boundary into the past without changing visit order.
      await pool.query(
        "UPDATE candidate_attempts SET deadline=clock_timestamp()-interval '1 second',version=version+1 WHERE team_plan_id=$1",
        [planId],
      );
      for (let i = 0; i < 6; i++) {
        const view = (await get("candidate/attempt", cookies[i]).expect(200))
          .body;
        assert.equal(view.progress.completed, 1);
        assert.equal(view.currentStation.actualPosition, ((i + 1) % 6) + 1);
        assert(view.remainingMs > 590000 && view.remainingMs < 600000);
      }
      const scores = (
        await pool.query(
          "SELECT q.score,q.maximum_score FROM question_auto_scores q JOIN candidate_attempts a ON a.id=q.attempt_id WHERE a.team_plan_id=$1",
          [planId],
        )
      ).rows;
      assert.equal(scores.length, 3);
      assert(scores.every((s) => s.score === 5 && s.maximum_score === 5));
      await pool.query(
        "UPDATE candidate_attempts SET deadline=clock_timestamp()-interval '1 hour',version=version+1 WHERE team_plan_id=$1",
        [planId],
      );
      for (let i = 0; i < 6; i++) {
        const view = (await get("candidate/attempt", cookies[i]).expect(200))
          .body;
        assert.equal(view.phase, "FINISHED");
        assert.equal(view.progress.completed, 6);
        await post(
          "candidate/attempt/action",
          { action: "START", version: view.version, operationId: randomUUID() },
          cookies[i],
        ).expect(409);
      }
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM question_auto_scores q JOIN candidate_attempts a ON a.id=q.attempt_id WHERE a.team_plan_id=$1",
            [planId],
          )
        ).rows[0].n,
        18,
      );
      assert.deepEqual(
        (await post(`${path}/${planId}/start`, start).expect(200)).body,
        begun,
      );
      await assert.rejects(
        pool.query("UPDATE team_runs SET started_at=now() WHERE plan_id=$1", [
          planId,
        ]),
        /append-only/,
      );
    } finally {
      await app.close();
      await pool.end();
    }
  },
);
