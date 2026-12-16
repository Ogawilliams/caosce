import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import { migrate } from "../scripts/migrate";
import { createApp } from "../apps/api/src/bootstrap";
import { hashPassword } from "../apps/api/src/security";
import { rotation } from "../apps/api/src/team-plans";
test("Team rotations: each offset visits six alternating stations without collision", () => {
  for (let start = 1; start <= 6; start++) {
    const route = rotation(start);
    assert.equal(route[0], start);
    assert.equal(new Set(route).size, 6);
    assert.equal(route.filter((n) => n % 2).length, 3);
    for (let i = 1; i < 6; i++) assert.notEqual(route[i] % 2, route[i - 1] % 2);
  }
  for (let round = 0; round < 6; round++)
    assert.equal(
      new Set(Array.from({ length: 6 }, (_, i) => rotation(i + 1)[round])).size,
      6,
    );
  for (const bad of [0, 7, 1.5, NaN]) assert.throws(() => rotation(bad));
});
test(
  "PostgreSQL team plans: persistence, roster eligibility, concurrent assignment, audit rollback and draft lock",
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
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,'Team admin',$3,'EXAM_ADMIN'),($4,$5,'Team examiner',$3,'EXAMINER')",
      [
        admin,
        `team-${suffix}`,
        await hashPassword(password),
        examiner,
        `team-examiner-${suffix}`,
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
      const staff = await login(`team-${suffix}`),
        other = await login(`team-examiner-${suffix}`);
      const post = (p: string, b: unknown) =>
        request(server)
          .post(`/api/${p}`)
          .set("Origin", origin)
          .set("Cookie", staff)
          .send(b);
      const get = (p: string, c = staff) =>
        request(server).get(`/api/${p}`).set("Cookie", c);
      const put = (p: string, b: unknown, c = staff) =>
        request(server)
          .put(`/api/${p}`)
          .set("Origin", origin)
          .set("Cookie", c)
          .send(b);
      const exam = (
        await post("examinations", {
          title: `Team plan ${suffix}`,
          programmeCode: "NURSING",
          academicSession: "2026/2027",
          markingMode: "SINGLE",
        }).expect(201)
      ).body;
      const path = `examinations/${exam.id}/team-plans`,
        ids: string[] = [];
      for (let i = 0; i < 7; i++) {
        const c = (
          await post("candidates", {
            fullName: `Team candidate ${i}`,
            matricNumber: `TEAM/${suffix}/${i}`,
            programmeCode: "NURSING",
            academicSession: "2026/2027",
            level: "300",
          }).expect(201)
        ).body;
        ids.push(c.id);
        if (i < 6)
          await post(`examinations/${exam.id}/candidates`, {
            candidateId: c.id,
            examinationNumber: `T-${suffix}-${i}`,
          }).expect(201);
      }
      const id = randomUUID(),
        body = {
          version: 0,
          name: "Team One",
          requireStationPairing: false,
          active: true,
          members: ids
            .slice(0, 6)
            .map((candidateId, i) => ({ candidateId, startPosition: i + 1 })),
        };
      await request(server).get(`/api/${path}`).expect(401);
      await get(path, other).expect(403);
      await put(`${path}/${id}`, body, other).expect(403);
      await request(server)
        .put(`/api/${path}/${id}`)
        .set("Cookie", staff)
        .set("Origin", "https://invalid.example")
        .send(body)
        .expect(403);
      await put(`${path}/${id}`, {
        ...body,
        members: [body.members[0], body.members[0]],
      }).expect(400);
      await put(`${path}/${id}`, {
        ...body,
        members: [{ candidateId: ids[6], startPosition: 1 }],
      }).expect(409);
      const saved = (await put(`${path}/${id}`, body).expect(200)).body;
      assert.equal(saved.version, 1);
      await assert.rejects(
        pool.query("DELETE FROM team_plans WHERE id=$1", [id]),
        /archived/,
      );
      await assert.rejects(
        pool.query("UPDATE team_plans SET name='No version' WHERE id=$1", [id]),
        /version must increment/,
      );

      const listed = (await get(path).expect(200)).body;
      assert.equal(listed.executionAvailable, true);
      assert.deepEqual(listed.plans[0].members[5].route, [6, 1, 2, 3, 4, 5]);
      await put(`${path}/${id}`, body).expect(409);
      await put(`${path}/${randomUUID()}`, {
        ...body,
        name: "Team Two",
      }).expect(409);
      await put(`${path}/${id}`, { ...body, version: 1, active: false }).expect(
        200,
      );
      const raced = await Promise.all([
        put(`${path}/${randomUUID()}`, { ...body, name: "Race One" }),
        put(`${path}/${randomUUID()}`, { ...body, name: "Race Two" }),
      ]);
      assert.deepEqual(raced.map((r) => r.status).sort(), [200, 409]);
      const winner = raced.find((r) => r.status === 200)!.body;
      const edits = await Promise.all([
        put(`${path}/${winner.id}`, {
          ...body,
          name: "First edit",
          version: 1,
        }),
        put(`${path}/${winner.id}`, {
          ...body,
          name: "Second edit",
          version: 1,
        }),
      ]);
      assert.deepEqual(edits.map((r) => r.status).sort(), [200, 409]);
      await pool.query(
        "CREATE FUNCTION team_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='TEAM_PLAN_SAVED' THEN RAISE EXCEPTION 'team audit rollback'; END IF; RETURN NEW; END $$",
      );
      await pool.query(
        "CREATE TRIGGER team_audit_failure BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION team_audit_failure()",
      );
      try {
        await put(`${path}/${winner.id}`, {
          ...body,
          version: 2,
          active: false,
        }).expect(500);
        assert.equal(
          (
            await pool.query("SELECT version FROM team_plans WHERE id=$1", [
              winner.id,
            ])
          ).rows[0].version,
          2,
        );
      } finally {
        await pool.query("DROP TRIGGER team_audit_failure ON audit_events");
        await pool.query("DROP FUNCTION team_audit_failure()");
      }
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM audit_events WHERE action='TEAM_PLAN_SAVED' AND entity_id=$1",
            [winner.id],
          )
        ).rows[0].n,
        2,
      );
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
              CAOSCE_BUILD_DIR: ".next-team-plans-e2e",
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
          const page = await browser.newPage();
          await page.goto("http://localhost:3100");
          await page
            .getByLabel("Username", { exact: true })
            .fill(`team-${suffix}`);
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
          await page
            .getByRole("button", { name: "Edit plan", exact: true })
            .click();
          await page
            .getByLabel("Team name", { exact: true })
            .fill("Browser Team Plan");
          await page
            .getByRole("button", { name: "Save team plan", exact: true })
            .click();
          await expect(
            page.getByRole("heading", {
              name: "Browser Team Plan",
              exact: false,
            }),
          ).toBeVisible();
          const planned = page.getByRole("article").filter({
            has: page.getByRole("heading", {
              name: "Browser Team Plan",
              exact: false,
            }),
          });
          await expect(planned.getByRole("row")).toHaveCount(7);
          await page.screenshot({
            path: resolve("work/team-plans-browser.png"),
            fullPage: true,
          });
          await page.setViewportSize({ width: 390, height: 844 });
          assert(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= window.innerWidth,
            ),
          );
          await page.reload();
          await page
            .getByRole("button", { name: "Delivery", exact: true })
            .click();
          await page
            .getByLabel("Examination for delivery", { exact: true })
            .selectOption(exam.id);
          await expect(
            page.getByRole("heading", {
              name: "Browser Team Plan",
              exact: false,
            }),
          ).toBeVisible();
        } finally {
          await browser?.close();
          web.kill();
          process.env.APP_ORIGIN = origin;
        }
      }
      await pool.query(
        "UPDATE examinations SET status='ACTIVE',version=version+1 WHERE id=$1",
        [exam.id],
      );
      await put(`${path}/${winner.id}`, {
        ...body,
        version: 2,
        active: false,
      }).expect(409);
      assert.equal((await get(path).expect(200)).body.plans.length, 2);
    } finally {
      await app.close();
      await pool.end();
    }
  },
);
