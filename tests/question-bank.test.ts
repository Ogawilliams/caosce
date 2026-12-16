import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import { migrate } from "../scripts/migrate";
import { hashPassword } from "../apps/api/src/security";
import { createApp } from "../apps/api/src/bootstrap";
test(
  "PostgreSQL: private question bank, revision conflicts, immutable copies and audited rollback",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.APP_ORIGIN = "http://localhost:3000";
    process.env.NODE_ENV = "test";
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await migrate(pool);
    const suffix = randomBytes(5).toString("hex"),
      password = `Bank-${randomBytes(12).toString("hex")}`,
      adminId = randomUUID();
    await pool.query(
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,'Bank administrator',$3,'EXAM_ADMIN'),($4,$5,'Bank examiner',$3,'EXAMINER')",
      [
        adminId,
        `bank-${suffix}`,
        await hashPassword(password),
        randomUUID(),
        `bank-examiner-${suffix}`,
      ],
    );
    const app = await createApp();
    try {
      const server = app.getHttpServer(),
        origin = "http://localhost:3000";
      const login = async (username: string) =>
        (
          await request(server)
            .post("/api/auth/login")
            .set("Origin", origin)
            .send({ username, password })
            .expect(200)
        ).headers["set-cookie"][0].split(";")[0];
      const cookie = await login(`bank-${suffix}`),
        examiner = await login(`bank-examiner-${suffix}`);
      const get = (p: string, c = cookie) =>
        request(server).get(`/api/${p}`).set("Cookie", c);
      const post = (p: string, b: unknown, c = cookie) =>
        request(server)
          .post(`/api/${p}`)
          .set("Cookie", c)
          .set("Origin", origin)
          .send(b);
      const patch = (p: string, b: unknown) =>
        request(server)
          .patch(`/api/${p}`)
          .set("Cookie", cookie)
          .set("Origin", origin)
          .send(b);
      const doc = {
        code: `bank-${suffix}`,
        title: `Hand hygiene ${suffix}`,
        programmeCode: "NURSING",
        competency: "Infection prevention",
        prompt: "Which hand hygiene action is safe?",
        mcq: {
          options: [
            { id: "A", label: "Skip washing" },
            { id: "B", label: "Clean hands before patient contact" },
            { id: "C", label: "Reuse dirty gloves" },
            { id: "D", label: "Ignore contact" },
          ],
          correctOptionId: "B",
          maximumScore: 5,
          additionalQuestions: [
            {
              id: randomUUID(),
              prompt: "Which related action is safe?",
              options: ["A", "B", "C", "D"].map((id) => ({
                id,
                label: `Related choice ${id}`,
              })),
              correctOptionId: "D",
              maximumScore: 3,
            },
          ],
        },
      };
      await request(server).get("/api/question-bank").expect(401);
      await get("question-bank", examiner).expect(403);
      await post("question-bank", doc, examiner).expect(403);
      await post("question-bank", {
        ...doc,
        mcq: { ...doc.mcq, correctOptionId: "E" },
      }).expect(400);
      await post("question-bank", {
        ...doc,
        mcq: {
          ...doc.mcq,
          options: doc.mcq.options.map((o) => ({ ...o, label: "same" })),
        },
      }).expect(400);
      await get("question-bank?limit=101").expect(400);
      await get("question-bank?secret=true").expect(400);
      let bank = (await post("question-bank", doc).expect(201)).body;
      assert.equal(bank.code, doc.code.toUpperCase());
      await post("question-bank", doc).expect(409);
      const list = (
        await get(
          `question-bank?search=${suffix}&programme=NURSING&limit=1`,
        ).expect(200)
      ).body;
      assert.equal(list.total, 1);
      assert.equal(list.items[0].id, bank.id);
      assert.equal(
        (
          await get(
            `question-bank?search=${suffix}&programme=MIDWIFERY`,
          ).expect(200)
        ).body.total,
        0,
      );
      assert.equal(
        (await get(`question-bank?search=${suffix}&offset=1`).expect(200)).body
          .items.length,
        0,
      );
      const exam = (
        await post("examinations", {
          title: `Bank exam ${suffix}`,
          programmeCode: "NURSING",
          academicSession: "2026/2027",
          markingMode: "SINGLE",
        }).expect(201)
      ).body;
      const copy = {
        questionId: bank.id,
        questionVersion: 1,
        code: "Q-01",
        name: "Copied hygiene question",
        position: 2,
        durationSeconds: 600,
        resultWeight: 3,
      };
      const path = `examinations/${exam.id}/stations/from-question-bank`;
      await post(path, { ...copy, mcq: doc.mcq }).expect(400);
      await post(path, copy, examiner).expect(403);
      await post(path, { ...copy, questionVersion: 2 }).expect(409);
      const station = (await post(path, copy).expect(201)).body;
      assert.equal(station.station_type, "QUESTION");
      assert.equal(station.question_bank_id, bank.id);
      assert.equal(station.question_bank_version, 1);
      assert.deepEqual(station.mcq, doc.mcq);
      assert.equal(station.candidate_instructions, doc.prompt);
      assert.equal(station.result_weight, 3);
      const update = {
        ...bank.document,
        version: 1,
        active: true,
        prompt: "Updated bank question?",
        mcq: { ...doc.mcq, correctOptionId: "C" },
      };
      const races = await Promise.all([
        patch(`question-bank/${bank.id}`, update),
        patch(`question-bank/${bank.id}`, update),
      ]);
      assert.deepEqual(races.map((r) => r.status).sort(), [200, 409]);
      bank = races.find((r) => r.status === 200)!.body;
      const frozen = (await get(`examinations/${exam.id}/stations`).expect(200))
        .body[0];
      assert.equal(frozen.mcq.correctOptionId, "B");
      assert.equal(frozen.candidate_instructions, doc.prompt);
      assert.equal(frozen.question_bank_version, 1);
      await post(path, { ...copy, code: "Q-02", position: 2 }).expect(409);
      bank = (
        await patch(`question-bank/${bank.id}`, {
          ...bank.document,
          version: bank.version,
          active: false,
        }).expect(200)
      ).body;
      assert.equal(
        (await get(`question-bank?search=${suffix}`).expect(200)).body.total,
        0,
      );
      assert.equal(
        (
          await get(`question-bank?search=${suffix}&status=ARCHIVED`).expect(
            200,
          )
        ).body.total,
        1,
      );
      await post(path, {
        ...copy,
        questionVersion: bank.version,
        code: "Q-02",
        position: 2,
      }).expect(409);
      await post("question-bank", doc).expect(409);
      const revisions = (
        await get(`question-bank/${bank.id}/revisions`).expect(200)
      ).body;
      assert.deepEqual(
        revisions.map((x: any) => x.version),
        [3, 2, 1],
      );
      assert.equal(revisions[2].document.mcq.correctOptionId, "B");
      await get(`question-bank/${bank.id}/revisions`, examiner).expect(403);
      await assert.rejects(
        pool.query(
          "UPDATE question_bank_revisions SET document='{}' WHERE question_id=$1",
          [bank.id],
        ),
      );
      const editStation = {
        code: station.code,
        name: station.name,
        stationType: "QUESTION",
        position: 2,
        durationSeconds: 600,
        candidateInstructions: station.candidate_instructions,
        examinerInstructions: "",
        competencies: station.competencies,
        weight: 0,
        resultWeight: 4,
        criteria: [],
        mcq: station.mcq,
        version: 1,
        active: true,
      };
      const metadata = (
        await patch(`stations/${station.id}`, editStation).expect(200)
      ).body;
      assert.equal(metadata.question_bank_id, bank.id);
      const detached = (
        await patch(`stations/${station.id}`, {
          ...editStation,
          version: 2,
          candidateInstructions: "Custom examination prompt",
        }).expect(200)
      ).body;
      assert.equal(detached.question_bank_id, null);
      const history = (
        await get(`stations/${station.id}/revisions`).expect(200)
      ).body;
      assert.equal(
        history.find((r: any) => r.version === 1).document
          .question_bank_version,
        1,
      );
      bank = (
        await patch(`question-bank/${bank.id}`, {
          ...bank.document,
          version: bank.version,
          active: true,
        }).expect(200)
      ).body;
      const mid = (
        await post("examinations", {
          title: `Midwifery bank ${suffix}`,
          programmeCode: "MIDWIFERY",
          academicSession: "2026/2027",
          markingMode: "SINGLE",
        }).expect(201)
      ).body;
      await post(`examinations/${mid.id}/stations/from-question-bank`, {
        ...copy,
        questionVersion: bank.version,
      }).expect(409);
      await pool.query("UPDATE examinations SET status='ACTIVE' WHERE id=$1", [
        exam.id,
      ]);
      await post(path, {
        ...copy,
        questionVersion: bank.version,
        code: "Q-02",
        position: 2,
      }).expect(409);
      const audits = (
        await pool.query(
          "SELECT details FROM audit_events WHERE entity_id=$1",
          [bank.id],
        )
      ).rows;
      assert.equal(audits.length, 4);
      assert(!JSON.stringify(audits).includes("correctOptionId"));
      await pool.query(
        "CREATE FUNCTION reject_bank_test_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action IN ('BANK_QUESTION_CREATED','BANK_QUESTION_UPDATED') THEN RAISE EXCEPTION 'bank audit test'; END IF; RETURN NEW; END $$; CREATE TRIGGER reject_bank_test_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_bank_test_audit()",
      );
      try {
        await post("question-bank", { ...doc, code: `FAIL-${suffix}` }).expect(
          500,
        );
        await patch(`question-bank/${bank.id}`, {
          ...bank.document,
          version: bank.version,
          active: false,
        }).expect(500);
        assert.equal(
          (
            await pool.query(
              "SELECT count(*) AS n FROM question_bank WHERE code=$1",
              [`FAIL-${suffix}`.toUpperCase()],
            )
          ).rows[0].n,
          "0",
        );
        assert.equal(
          (
            await pool.query("SELECT version FROM question_bank WHERE id=$1", [
              bank.id,
            ])
          ).rows[0].version,
          4,
        );
        assert.equal(
          (
            await pool.query(
              "SELECT count(*) AS n FROM question_bank_revisions WHERE question_id=$1",
              [bank.id],
            )
          ).rows[0].n,
          "4",
        );
      } finally {
        await pool.query(
          "DROP TRIGGER reject_bank_test_audit ON audit_events; DROP FUNCTION reject_bank_test_audit()",
        );
      }
      await pool.query("UPDATE users SET active=false WHERE id=$1", [adminId]);
      await get("question-bank").expect(401);
    } finally {
      await app.close();
      await pool.end();
    }
  },
);
