import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import { migrate } from "../scripts/migrate";
import { hashPassword } from "../apps/api/src/security";
import { createApp } from "../apps/api/src/bootstrap";
// This suite runs only against a dedicated expendable PostgreSQL database.
test(
  "PostgreSQL: migrations, sessions, authorization, validation, atomic audits and persistence",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.APP_ORIGIN = "http://localhost:3000";
    process.env.NODE_ENV = "test";
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await migrate(pool);
    await migrate(pool);
    const password = randomBytes(24).toString("hex");
    const suffix = randomBytes(5).toString("hex");
    const admin = `admin-${suffix}`,
      examiner = `examiner-${suffix}`;
    for (const [name, role] of [
      [admin, "SUPER_ADMIN"],
      [examiner, "EXAMINER"],
    ])
      await pool.query(
        "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$3,$4,$5)",
        [randomUUID(), name, name, await hashPassword(password), role],
      );
    let app = await createApp();
    try {
      let server = app.getHttpServer();
      const origin = "http://localhost:3000";
      await request(server).get("/api/examinations").expect(401);
      await request(server)
        .post("/api/auth/login")
        .send({ username: admin, password })
        .expect(403);
      await request(server)
        .post("/api/auth/login")
        .set("Origin", origin)
        .send({ username: admin, password: "incorrect" })
        .expect(401);
      const login = await request(server)
        .post("/api/auth/login")
        .set("Origin", origin)
        .send({ username: admin, password })
        .expect(200);
      const cookie = login.headers["set-cookie"][0].split(";")[0];
      assert.match(login.headers["set-cookie"][0], /HttpOnly/);
      assert.match(login.headers["set-cookie"][0], /SameSite=Strict/);
      const restricted = await request(server)
        .post("/api/auth/login")
        .set("Origin", origin)
        .send({ username: examiner, password })
        .expect(200);
      await request(server)
        .get("/api/examinations")
        .set("Cookie", restricted.headers["set-cookie"])
        .expect(403);
      const exam = {
        title: `Midwifery finals ${suffix}`,
        programmeCode: "MIDWIFERY",
        academicSession: "2026/2027",
        markingMode: "DUAL",
      };
      await request(server)
        .post("/api/examinations")
        .set("Origin", origin)
        .set("Cookie", cookie)
        .send({ ...exam, status: "ACTIVE" })
        .expect(400);
      const saved = await request(server)
        .post("/api/examinations")
        .set("Origin", origin)
        .set("Cookie", cookie)
        .send(exam)
        .expect(201);
      assert.equal(saved.body.status, "DRAFT");
      assert.equal(saved.body.candidate_capacity, 100);
      const { rows } = await pool.query(
        "SELECT * FROM audit_events WHERE entity_id=$1",
        [saved.body.id],
      );
      assert.equal(rows.length, 1);
      await assert.rejects(
        pool.query(
          "UPDATE audit_events SET action='TAMPERED' WHERE entity_id=$1",
          [saved.body.id],
        ),
        /append-only/,
      );
      // Prove transaction rollback when audit insertion fails.
      await pool.query(
        `CREATE FUNCTION test_reject_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='EXAM_CREATED' THEN RAISE EXCEPTION 'test audit failure'; END IF; RETURN NEW; END $$`,
      );
      await pool.query(
        "CREATE TRIGGER test_audit_failure BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION test_reject_audit()",
      );
      try {
        await request(server)
          .post("/api/examinations")
          .set("Origin", origin)
          .set("Cookie", cookie)
          .send({ ...exam, title: `Rollback ${suffix}` })
          .expect(500);
        assert.equal(
          (
            await pool.query("SELECT id FROM examinations WHERE title=$1", [
              `Rollback ${suffix}`,
            ])
          ).rows.length,
          0,
        );
      } finally {
        await pool.query("DROP TRIGGER test_audit_failure ON audit_events");
        await pool.query("DROP FUNCTION test_reject_audit()");
      }
      await app.close();
      app = await createApp();
      server = app.getHttpServer();
      const listed = await request(server)
        .get("/api/examinations")
        .set("Cookie", cookie)
        .expect(200);
      assert(listed.body.some((e: { id: string }) => e.id === saved.body.id));
      await pool.query(
        "UPDATE sessions SET expires_at=now()-interval '1 second' WHERE user_id=(SELECT id FROM users WHERE username=$1)",
        [examiner],
      );
      await request(server)
        .get("/api/auth/me")
        .set("Cookie", restricted.headers["set-cookie"])
        .expect(401);
      await request(server)
        .post("/api/auth/logout")
        .set("Origin", origin)
        .set("Cookie", cookie)
        .expect(200);
      await request(server)
        .get("/api/auth/me")
        .set("Cookie", cookie)
        .expect(401);
      for (let i = 0; i < 5; i++)
        await request(server)
          .post("/api/auth/login")
          .set("Origin", origin)
          .send({ username: admin, password: "wrong" })
          .expect(401);
      await request(server)
        .post("/api/auth/login")
        .set("Origin", origin)
        .send({ username: admin, password })
        .expect(401);
    } finally {
      await app.close();
      await pool.end();
    }
  },
);
