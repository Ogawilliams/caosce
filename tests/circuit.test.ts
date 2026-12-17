import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import {
  circuitBlockers,
  STATION_SECONDS,
  CIRCUIT_SECONDS,
  stationKind,
} from "../apps/api/src/circuit";
import { migrate } from "../scripts/migrate";
import { hashPassword } from "../apps/api/src/security";
import { createApp } from "../apps/api/src/bootstrap";
const key = {
  options: [
    { id: "A", label: "Unsafe action" },
    { id: "B", label: "Correct action" },
    { id: "C", label: "Another unsafe action" },
    { id: "D", label: "No action" },
  ],
  correctOptionId: "B",
  maximumScore: 5,
};
const extraId = "b5c29408-9b14-4dfd-a368-4f099e7145bc";
const multiKey = {
  ...key,
  additionalQuestions: [
    {
      id: extraId,
      prompt: "What should happen next?",
      options: key.options,
      correctOptionId: "A",
      maximumScore: 2,
    },
  ],
};
const multiAnswer = JSON.stringify({ Q1: "B", [extraId]: "A" });
test("CAOSCE contract: exactly six alternating stations, 600 seconds each, 3600 seconds total", () => {
  const valid = Array.from({ length: 6 }, (_, i) => ({
    position: i + 1,
    station_type: stationKind(i + 1),
    duration_seconds: 600,
    mcq: i % 2 ? key : null,
  }));
  assert.equal(STATION_SECONDS, 600);
  assert.equal(CIRCUIT_SECONDS, 3600);
  assert.deepEqual(circuitBlockers(valid), []);
  for (const broken of [
    valid.slice(0, 5),
    [...valid, ...valid.map((s) => ({ ...s, position: s.position + 6 }))],
    valid.map((s) => ({ ...s, duration_seconds: 300 })),
    valid.map((s) => ({
      ...s,
      station_type: s.position % 2 ? "QUESTION" : "ASSESSED",
    })),
    valid.map((s) => ({ ...s, mcq: null })),
    valid.map((s) => ({ ...s, position: 1 })),
  ])
    assert(circuitBlockers(broken).length > 0);
});
test(
  "PostgreSQL CAOSCE: six-station enforcement, absolute rotation, timeout scoring, late-write lock and no backward navigation",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.APP_ORIGIN = "http://localhost:3000";
    process.env.COOKIE_SECURE = "false";
    process.env.NODE_ENV = "test";
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await migrate(pool);
    const suffix = randomBytes(5).toString("hex"),
      password = `Circuit-${randomBytes(12).toString("hex")}`,
      admin = randomUUID(),
      examiner = randomUUID();
    await pool.query(
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,'Circuit admin',$3,'EXAM_ADMIN'),($4,$5,'Circuit examiner',$3,'EXAMINER')",
      [
        admin,
        `circuit-${suffix}`,
        await hashPassword(password),
        examiner,
        `circuit-examiner-${suffix}`,
      ],
    );
    const app = await createApp();
    try {
      const server = app.getHttpServer(),
        origin = "http://localhost:3000";
      const auth = await request(server)
        .post("/api/auth/login")
        .set("Origin", origin)
        .send({ username: `circuit-${suffix}`, password })
        .expect(200);
      const staff = auth.headers["set-cookie"][0].split(";")[0];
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
          title: `Six station circuit ${suffix}`,
          programmeCode: "NURSING",
          academicSession: "2026/2027",
          markingMode: "SINGLE",
          candidateCapacity: 10,
        }).expect(201)
      ).body;
      const candidate = (
        await post("candidates", {
          fullName: "Circuit Candidate",
          matricNumber: `CIR/${suffix}`,
          programmeCode: "NURSING",
          academicSession: "2026/2027",
          level: "300",
        }).expect(201)
      ).body;
      await post(`examinations/${exam.id}/candidates`, {
        candidateId: candidate.id,
        examinationNumber: `C-${suffix}`,
      }).expect(201);
      await post(`examinations/${exam.id}/examiners`, {
        examinerId: examiner,
      }).expect(201);
      const base = {
        name: "Station",
        code: "P1",
        position: 1,
        durationSeconds: 600,
        stationType: "ASSESSED",
        candidateInstructions: "Perform hand hygiene.",
        examinerInstructions: "Observe the steps.",
        competencies: "Safe care",
        weight: 1,
        resultWeight: 1,
        criteria: [
          {
            label: "Performs the step",
            kind: "BINARY",
            maxScore: 1,
            weight: 1,
            criticalFail: false,
            criticalThreshold: 0,
          },
        ],
        mcq: null,
      };
      const stationPath = `examinations/${exam.id}/stations`;
      await post(stationPath, { ...base, durationSeconds: 300 }).expect(400);
      await post(stationPath, { ...base, position: 2 }).expect(400);
      await post(stationPath, { ...base, position: 7 }).expect(400);
      const p1 = (await post(stationPath, base).expect(201)).body;
      await post(`stations/${p1.id}/examiners`, {
        examinerId: examiner,
      }).expect(201);
      const control = {
        action: "OPEN",
        version: 1,
        operationId: randomUUID(),
        reason: "Verified six-station circuit",
      };
      const blocked = await post(
        `examinations/${exam.id}/marking/control`,
        control,
      ).expect(409);
      assert(blocked.body.message.includes("exactly 6"));
      for (let position = 2; position <= 6; position++) {
        const procedure = position % 2 === 1;
        const s = (
          await post(stationPath, {
            ...base,
            code: `S${position}`,
            name: `Station ${position}`,
            position,
            stationType: procedure ? "ASSESSED" : "QUESTION",
            weight: procedure ? 1 : 0,
            criteria: procedure ? base.criteria : [],
            mcq: procedure ? null : position === 2 ? multiKey : key,
          }).expect(201)
        ).body;
        if (procedure)
          await post(`stations/${s.id}/examiners`, {
            examinerId: examiner,
          }).expect(201);
      }
      const ready = (
        await get(`examinations/${exam.id}/station-readiness`).expect(200)
      ).body;
      assert.equal(ready.configurationComplete, true);
      assert.equal(ready.stationCount, 6);
      assert.equal(ready.totalDurationSeconds, 3600);
      await post(`examinations/${exam.id}/marking/control`, control).expect(
        200,
      );
      const admission = (
        await post(
          `examinations/${exam.id}/candidates/${candidate.id}/admission`,
          {
            version: 0,
            identityVerified: true,
            deviceApproved: true,
            devicePolicy: "MANAGED_ONLY",
            deviceReference: "Wired LAN station laptop 1",
            reason: "Identity and kiosk checked",
          },
        ).expect(200)
      ).body;
      const login = await post("candidate/login", {
        examinationId: exam.id,
        examinationNumber: `C-${suffix}`,
        accessCode: admission.accessCode,
      }).expect(200);
      const cookie = login.headers["set-cookie"][0].split(";")[0];
      let view = (await get("candidate/attempt", cookie).expect(200)).body;
      assert.equal(view.progress.total, 6);
      assert.equal(view.phase, "READY");
      const action = (
        action: string,
        response?: string,
        version = view.version,
      ) => ({
        action,
        version,
        operationId: randomUUID(),
        ...(response === undefined ? {} : { response }),
      });
      const firstStart = action("START");
      await post("candidate/attempt/action", firstStart, cookie).expect(200);
      view = (await get("candidate/attempt", cookie).expect(200)).body;
      assert.equal(view.currentStation.stationType, "ASSESSED");
      assert(view.remainingMs <= 600000 && view.remainingMs > 590000);
      await post(
        "candidate/attempt/action",
        action("FINISH", ""),
        cookie,
      ).expect(409);
      for (const action of ["PAUSE", "RESUME", "EXTEND"])
        await post(
          `examinations/${exam.id}/attempts/${view.attemptId}/control`,
          {
            action,
            version: view.version,
            operationId: randomUUID(),
            reason: "Attempt to change fixed time",
            ...(action === "EXTEND" ? { seconds: 60 } : {}),
          },
        ).expect(409);
      // Move server time across the boundary by altering only the fixture deadline.
      const expired = new Date(Date.now() - 1000);
      await pool.query(
        "UPDATE candidate_attempts SET deadline=$2,version=version+1 WHERE id=$1",
        [view.attemptId, expired],
      );
      view = (await get("candidate/attempt", cookie).expect(200)).body;
      assert.equal(view.phase, "RUNNING");
      assert.equal(view.currentStation.stationType, "QUESTION");
      assert.equal(view.progress.completed, 1);
      await request(server)
        .get(`/api/examinations/${exam.id}/live-monitor`)
        .expect(401);
      const examinerLogin = await post("auth/login", {
        username: `circuit-examiner-${suffix}`,
        password,
      }).expect(200);
      await get(
        `examinations/${exam.id}/live-monitor`,
        examinerLogin.headers["set-cookie"][0].split(";")[0],
      ).expect(403);
      const monitor = (
        await get(`examinations/${exam.id}/live-monitor`).expect(200)
      ).body;
      assert.equal(monitor.candidates[0].station_position, 2);
      assert.equal(monitor.candidates[0].completed, 1);
      for (const secret of [
        "snapshot",
        "correctOptionId",
        "response",
        "token_hash",
        "access_code",
      ])
        assert(!JSON.stringify(monitor).includes(secret));
      assert.equal(
        new Date(view.deadline).getTime(),
        expired.getTime() + 600000,
      );
      assert(!JSON.stringify(view).includes("correctOptionId"));
      await post("candidate/attempt/action", action("START"), cookie).expect(
        409,
      );
      await post(
        "candidate/attempt/action",
        { ...action("SAVE", "B"), position: 1 },
        cookie,
      ).expect(400);
      await post(
        "candidate/attempt/action",
        action("SAVE", JSON.stringify({ unknown: "A" })),
        cookie,
      ).expect(400);
      const save = action("SAVE", multiAnswer);
      await post("candidate/attempt/action", save, cookie).expect(200);
      view = (await get("candidate/attempt", cookie).expect(200)).body;
      assert.equal(view.response, multiAnswer);
      const secondEnd = new Date(Date.now() - 10);
      await pool.query(
        "UPDATE candidate_attempts SET deadline=$2,version=version+1 WHERE id=$1",
        [view.attemptId, secondEnd],
      );
      await post(
        "candidate/attempt/action",
        action("SAVE", "A"),
        cookie,
      ).expect(409);
      view = (await get("candidate/attempt", cookie).expect(200)).body;
      assert.equal(view.currentStation.stationType, "ASSESSED");
      assert.equal(view.progress.completed, 2);
      const scored = (
        await pool.query(
          "SELECT q.score,q.maximum_score,q.algorithm,s.response,s.finished_at FROM question_auto_scores q JOIN candidate_station_attempts s USING(attempt_id,position) WHERE q.attempt_id=$1 AND q.position=2",
          [view.attemptId],
        )
      ).rows[0];
      assert.equal(Number(scored.score), 7);
      assert.equal(Number(scored.maximum_score), 7);
      assert.equal(scored.algorithm, "MCQ_SET_V2");
      const resultView = (
        await get(`examinations/${exam.id}/results-overview`).expect(200)
      ).body;
      assert(JSON.stringify(resultView).includes('"maximum":7'));
      // The trigger must reject a forged score even when the primary key also exists.
      await assert.rejects(
        pool.query(
          "INSERT INTO question_auto_scores(attempt_id,position,score,maximum_score,algorithm) VALUES($1,2,6,7,'MCQ_SET_V2')",
          [view.attemptId],
        ),
        /frozen answer key/,
      );
      assert.equal(scored.response, multiAnswer);
      assert.equal(new Date(scored.finished_at).getTime(), secondEnd.getTime());
      await assert.rejects(
        pool.query(
          "UPDATE candidate_station_attempts SET response='A' WHERE attempt_id=$1 AND position=2",
          [view.attemptId],
        ),
      );
      // Reproduce a preserved historical written Question snapshot with JSON null.
      const legacyCandidate = randomUUID(),
        legacyAttempt = randomUUID();
      await pool.query(
        "INSERT INTO candidates(id,full_name,matric_number,programme_code,level,academic_session) SELECT $1,full_name,matric_number||'/LEGACY',programme_code,level,academic_session FROM candidates WHERE id=$2",
        [legacyCandidate, candidate.id],
      );
      await pool.query(
        "INSERT INTO candidate_enrolments(examination_id,candidate_id,examination_number,assigned_by) VALUES($1,$2,$3,$4)",
        [exam.id, legacyCandidate, `LEGACY-${suffix}`.toUpperCase(), admin],
      );
      await pool.query(
        "INSERT INTO candidate_attempts(id,examination_id,candidate_id,candidate_snapshot) VALUES($1,$2,$3,'{}')",
        [legacyAttempt, exam.id, legacyCandidate],
      );
      await pool.query(
        "INSERT INTO candidate_station_attempts(attempt_id,examination_id,position,station_id,station_version,snapshot,response,finished_at,outcome) SELECT $1,examination_id,position,station_id,station_version,jsonb_set(snapshot,'{mcq}','null'::jsonb),'Historical written answer',finished_at,outcome FROM candidate_station_attempts WHERE attempt_id=$2 AND position=2",
        [legacyAttempt, view.attemptId],
      );
      await assert.rejects(
        pool.query(
          "INSERT INTO question_auto_scores(attempt_id,position,score,maximum_score,algorithm) VALUES($1,2,0,5,'MCQ_EXACT_V1')",
          [legacyAttempt],
        ),
        /real frozen answer key/,
      );
      // Several missed boundaries must catch up without a fresh Start or extra time.
      await pool.query(
        "UPDATE candidate_attempts SET deadline=clock_timestamp()-interval '31 minutes',version=version+1 WHERE id=$1",
        [view.attemptId],
      );
      view = (await get("candidate/attempt", cookie).expect(200)).body;
      assert.equal(view.phase, "FINISHED");
      assert.equal(view.progress.completed, 6);
      assert.equal(view.currentStation, null);
      assert.equal(
        (
          await pool.query(
            "SELECT count(*) AS n FROM question_auto_scores WHERE attempt_id=$1",
            [view.attemptId],
          )
        ).rows[0].n,
        "3",
      );
      await post("candidate/attempt/action", action("START"), cookie).expect(
        409,
      );
      await post(
        "candidate/attempt/action",
        action("SAVE", "B"),
        cookie,
      ).expect(409);
      if (process.env.RUN_BROWSER_TESTS === "1") {
        const browserCandidate = (
          await post("candidates", {
            fullName: "Browser Circuit Candidate",
            matricNumber: `CIR/BROWSER/${suffix}`,
            programmeCode: "NURSING",
            academicSession: "2026/2027",
            level: "300",
          }).expect(201)
        ).body;
        // The roster is already frozen; this isolated fixture represents a second
        // pre-enrolled candidate so browser checks do not modify production rules.
        await pool.query(
          "INSERT INTO candidate_enrolments(examination_id,candidate_id,examination_number,assigned_by) VALUES($1,$2,$3,$4)",
          [exam.id, browserCandidate.id, `CB-${suffix.toUpperCase()}`, admin],
        );
        const code = (
          await post(
            `examinations/${exam.id}/candidates/${browserCandidate.id}/admission`,
            {
              version: 0,
              identityVerified: true,
              deviceApproved: true,
              devicePolicy: "MANAGED_ONLY",
              deviceReference: "Wired browser station",
              reason: "Identity and kiosk checked",
            },
          ).expect(200)
        ).body.accessCode;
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
              CAOSCE_BUILD_DIR: ".next-circuit-e2e",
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
          assert(ready, "Circuit browser server starts");
          const temp = resolve("work/browser-temp");
          await mkdir(temp, { recursive: true });
          process.env.TEMP = temp;
          process.env.TMP = temp;
          browser = await chromium.launch({
            headless: true,
            ...(process.platform === "win32" ? { channel: "chrome" } : {}),
          });
          const context = await browser.newContext();
          const page = await context.newPage();
          // Legacy admitted session remains supported while the candidate entry UI
          // now requires a paired station and matric number.
          const signedIn = await context.request.post(
            "http://localhost:3100/api/candidate/login",
            {
              headers: { Origin: "http://localhost:3100" },
              data: {
                examinationId: exam.id,
                examinationNumber: `CB-${suffix}`,
                accessCode: code,
              },
            },
          );
          assert.equal(signedIn.status(), 200);
          await page.goto(`http://localhost:3100/candidate`);
          await page
            .getByLabel("Recovery private access code", { exact: true })
            .fill(code);
          await page
            .getByRole("button", { name: "Unlock saved answers", exact: true })
            .click();
          await page
            .getByRole("button", { name: "Start station", exact: true })
            .click();
          const attemptId = (
            await pool.query(
              "SELECT id FROM candidate_attempts WHERE examination_id=$1 AND candidate_id=$2",
              [exam.id, browserCandidate.id],
            )
          ).rows[0].id;
          await pool.query(
            "UPDATE candidate_attempts SET phase='RUNNING',deadline=clock_timestamp()-interval '1 second',remaining_ms=0,version=version+1 WHERE id=$1",
            [attemptId],
          );
          await expect(
            page.getByRole("radio", {
              name: "Choice B: Correct action",
              exact: true,
            }),
          ).toBeVisible({ timeout: 15000 });
          await expect(
            page.getByRole("button", { name: "Start station", exact: true }),
          ).toHaveCount(0);
          await expect(
            page.getByRole("button", { name: "Finish station", exact: true }),
          ).toHaveCount(0);
          assert(
            await page.evaluate(
              () =>
                !document.dispatchEvent(
                  new MouseEvent("contextmenu", {
                    bubbles: true,
                    cancelable: true,
                  }),
                ),
            ),
            "Right-click is blocked",
          );
          assert(
            await page.evaluate(
              () =>
                !document.dispatchEvent(
                  new Event("paste", { bubbles: true, cancelable: true }),
                ),
            ),
            "Paste is blocked",
          );
          let blockedSaves = 0;
          await page.route("**/api/candidate/attempt/action", async (route) => {
            if (route.request().postDataJSON().action === "SAVE") {
              blockedSaves++;
              await route.abort("failed");
            } else await route.continue();
          });
          await page
            .getByRole("radio", {
              name: "Choice B: Correct action",
              exact: true,
            })
            .check();
          await page
            .getByRole("radio", {
              name: "Question 2 choice A: Unsafe action",
              exact: true,
            })
            .check();
          await expect
            .poll(() => blockedSaves, { timeout: 15000 })
            .toBeGreaterThan(0);
          assert.equal(
            (
              await pool.query(
                "SELECT response FROM candidate_station_attempts WHERE attempt_id=$1 AND position=2",
                [attemptId],
              )
            ).rows[0].response,
            "",
          );
          const encrypted = await page.evaluate(
            async () =>
              new Promise<string>((done, fail) => {
                const req = indexedDB.open("caosce-encrypted-drafts-v1", 1);
                req.onerror = () => fail(req.error);
                req.onsuccess = () => {
                  const db = req.result,
                    tx = db.transaction("drafts", "readonly"),
                    all = tx.objectStore("drafts").getAll();
                  tx.oncomplete = () => {
                    done(JSON.stringify(all.result));
                    db.close();
                  };
                  tx.onerror = () => fail(tx.error);
                };
              }),
          );
          assert(!encrypted.includes(code));
          assert(!encrypted.includes(attemptId));
          assert(
            encrypted.includes('"payload":{'),
            "An encrypted answer is durable before transmission",
          );
          page.once("dialog", (d) => d.accept());
          await page.reload();
          await expect(
            page.getByLabel("Recovery private access code", { exact: true }),
          ).toBeVisible({ timeout: 15000 });
          await expect(
            page.getByRole("radio", {
              name: "Choice B: Correct action",
              exact: true,
            }),
          ).toBeDisabled();
          await page.unroute("**/api/candidate/attempt/action");
          await page
            .getByLabel("Recovery private access code", { exact: true })
            .fill(code);
          await page
            .getByRole("button", { name: "Unlock saved answers", exact: true })
            .click();
          await expect(
            page.getByRole("radio", {
              name: "Choice B: Correct action",
              exact: true,
            }),
          ).toBeChecked({ timeout: 15000 });

          await expect
            .poll(
              async () =>
                (
                  await pool.query(
                    "SELECT response FROM candidate_station_attempts WHERE attempt_id=$1 AND position=2",
                    [attemptId],
                  )
                ).rows[0].response,
              { timeout: 15000 },
            )
            .toBe(multiAnswer);
          await expect(
            page.getByRole("radio", {
              name: "Question 2 choice A: Unsafe action",
              exact: true,
            }),
          ).toBeChecked();
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({
            path: resolve("work/multi-question-browser.png"),
            fullPage: true,
          });
          await pool.query(
            "UPDATE candidate_attempts SET deadline=clock_timestamp()+interval '3 seconds',version=version+1 WHERE id=$1",
            [attemptId],
          );
          await page
            .getByRole("button", {
              name: "Refresh candidate status",
              exact: true,
            })
            .click();
          await expect(page.getByRole("timer")).toContainText("00:0", {
            timeout: 10000,
          });
          await context.setOffline(true);
          await expect(page.getByRole("timer")).toContainText("00:00", {
            timeout: 10000,
          });
          await expect(page.getByRole("radio")).toHaveCount(0);
          const movement = page.getByRole("region", {
            name: "Station movement guidance",
          });
          await expect(
            movement.getByRole("heading", {
              name: "Station 2 locked",
              exact: true,
            }),
          ).toBeVisible();
          await expect(
            movement.getByText("Next scheduled station: Station 3", {
              exact: false,
            }),
          ).toBeVisible();
          await expect(
            page.getByText("Perform hand hygiene.", { exact: true }),
          ).toHaveCount(0);
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({
            path: resolve("work/station-movement-locked.png"),
            fullPage: true,
          });

          await expect
            .poll(
              async () =>
                (
                  await pool.query(
                    "SELECT current_position FROM candidate_attempts WHERE id=$1",
                    [attemptId],
                  )
                ).rows[0].current_position,
              { timeout: 10000 },
            )
            .toBe(3);
          await context.setOffline(false);
          await expect(
            page.getByText("2 of 6 stations finalized", { exact: false }),
          ).toBeVisible({ timeout: 15000 });
          await expect(page.getByRole("radio")).toHaveCount(0);
          await page.reload();
          await expect(
            page.getByText("2 of 6 stations finalized", { exact: false }),
          ).toBeVisible({ timeout: 15000 });
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({
            path: resolve("work/circuit-browser.png"),
            fullPage: true,
          });
          const staffContext = await browser.newContext();
          const staffPage = await staffContext.newPage();
          await staffPage.goto("http://localhost:3100");
          await staffPage
            .getByLabel("Username", { exact: true })
            .fill(`circuit-${suffix}`);
          await staffPage
            .getByLabel("Password", { exact: true })
            .fill(password);
          await staffPage
            .getByRole("button", { name: "Sign in securely", exact: true })
            .click();
          await staffPage
            .getByRole("button", { name: "Delivery", exact: true })
            .click();
          await staffPage
            .getByLabel("Examination for delivery", { exact: true })
            .selectOption(exam.id);
          const live = staffPage.getByRole("region", {
            name: "Live examination monitor",
            exact: true,
          });
          await expect(
            live.getByText("Browser Circuit Candidate", { exact: false }),
          ).toBeVisible();
          await expect(
            live.getByText("3 \u00b7 Procedure", { exact: true }),
          ).toBeVisible();
          await staffPage.screenshot({
            path: resolve("work/live-monitor-browser.png"),
            fullPage: true,
          });
          await staffPage.setViewportSize({ width: 390, height: 844 });
          assert(
            await staffPage.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            "Monitoring table scrolls within mobile layout",
          );
          await staffPage
            .getByRole("button", { name: "Question bank", exact: true })
            .click();
          await staffPage
            .getByLabel("Bank question code", { exact: true })
            .fill(`SET-${suffix}`);
          await staffPage
            .getByLabel("Bank question title", { exact: true })
            .fill("Browser authored question set");
          await staffPage
            .getByLabel("Bank question prompt", { exact: true })
            .fill("First clinical question");
          for (const id of ["A", "B", "C", "D"])
            await staffPage
              .getByLabel(`Bank choice ${id}`, { exact: true })
              .fill(`First choice ${id}`);
          await staffPage
            .getByRole("button", { name: "Add another question", exact: true })
            .click();
          const extra = staffPage.getByRole("group", {
            name: "Additional question 2",
            exact: true,
          });
          await extra
            .getByLabel("Question prompt", { exact: true })
            .fill("Second clinical question");
          for (const id of ["A", "B", "C", "D"])
            await extra
              .getByLabel(`Choice ${id}`, { exact: true })
              .fill(`Second choice ${id}`);
          await extra
            .getByLabel("Correct answer", { exact: true })
            .selectOption("D");
          await extra
            .getByLabel("Marks for this question", { exact: true })
            .fill("3");
          await staffPage
            .getByRole("button", { name: "Save bank question", exact: true })
            .click();
          await expect
            .poll(
              async () =>
                (
                  await pool.query(
                    "SELECT document->'mcq'->'additionalQuestions'->0->>'prompt' AS prompt FROM question_bank WHERE code=$1",
                    [`SET-${suffix}`.toUpperCase()],
                  )
                ).rows[0]?.prompt,
            )
            .toBe("Second clinical question");
          await expect(
            staffPage.getByRole("group", {
              name: "Additional question 2",
              exact: true,
            }),
          ).toHaveCount(0);
          await staffPage.screenshot({
            path: resolve("work/question-set-editor-browser.png"),
            fullPage: true,
          });
          await staffContext.close();
        } finally {
          await browser?.close();
          web.kill();
        }
      }
    } finally {
      await app.close();
      await pool.end();
    }
  },
);
