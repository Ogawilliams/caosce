import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import { migrate } from "../scripts/migrate";
import { hashPassword } from "../apps/api/src/security";
import { createApp } from "../apps/api/src/bootstrap";
import { readEnrolmentCsv } from "../apps/api/src/enrolment-import";
test("Assignment CSV: exact headers, normalized identifiers, strict fields and quoted CSV", () => {
  const rows = readEnrolmentCsv(
    '\uFEFFexaminationNumber,matricNumber\r\ne-01,"nu/001"',
  );
  assert.equal(rows[0].values.matricNumber, "NU/001");
  assert.equal(rows[0].values.examinationNumber, "E-01");
  assert.equal(rows[0].errors.length, 0);
  assert.throws(() =>
    readEnrolmentCsv("candidateId,examinationNumber\n123,E-01"),
  );
  assert.throws(() =>
    readEnrolmentCsv('matricNumber,examinationNumber\n"unclosed'),
  );
  assert(
    readEnrolmentCsv("matricNumber,examinationNumber\nNU/01,E-01,extra")[0]
      .errors.length > 0,
  );
  assert(
    readEnrolmentCsv("matricNumber,examinationNumber\nNU/01,invalid number")[0]
      .errors.length > 0,
  );
});
test(
  "PostgreSQL: bulk enrolment eligibility, reserved numbers, atomic auditing, capacity races and retry receipts",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.APP_ORIGIN = "http://localhost:3000";
    process.env.NODE_ENV = "test";
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await migrate(pool);
    const suffix = randomBytes(5).toString("hex"),
      password = `Enrol-${randomBytes(12).toString("hex")}`,
      admin = randomUUID();
    await pool.query(
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,'Enrolment admin',$3,'EXAM_ADMIN'),($4,$5,'Enrolment examiner',$3,'EXAMINER')",
      [
        admin,
        `enrol-${suffix}`,
        await hashPassword(password),
        randomUUID(),
        `enrol-examiner-${suffix}`,
      ],
    );
    const candidates = [] as { id: string; matric: string }[];
    for (let i = 0; i < 6; i++) {
      const id = randomUUID(),
        matric = `BULK/${suffix.toUpperCase()}/${i}`;
      await pool.query(
        "INSERT INTO candidates(id,full_name,matric_number,programme_code,level,academic_session,active) VALUES($1,$2,$3,$4,'300',$5,$6)",
        [
          id,
          `Enrol candidate ${i}`,
          matric,
          i === 3 ? "MIDWIFERY" : "NURSING",
          i === 4 ? "2025/2026" : "2026/2027",
          i !== 5,
        ],
      );
      candidates.push({ id, matric });
    }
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
      const cookie = await login(`enrol-${suffix}`),
        examiner = await login(`enrol-examiner-${suffix}`);
      const post = (path: string, body: unknown, c = cookie) =>
        request(server)
          .post(`/api/${path}`)
          .set("Origin", origin)
          .set("Cookie", c)
          .send(body);
      const exam = async (capacity = 10) =>
        (
          await post("examinations", {
            title: `Enrol ${suffix} ${randomUUID()}`,
            programmeCode: "NURSING",
            academicSession: "2026/2027",
            markingMode: "SINGLE",
            candidateCapacity: capacity,
          }).expect(201)
        ).body;
      const csv = (...pairs: [number, string][]) =>
        "matricNumber,examinationNumber\r\n" +
        pairs.map(([i, n]) => `${candidates[i].matric},${n}`).join("\r\n");
      const preview = async (e: any, text: string) =>
        (
          await post(`examinations/${e.id}/candidate-import/preview`, {
            csv: text,
          }).expect(200)
        ).body;
      const payload = (
        report: any,
        text: string,
        operationId = randomUUID(),
      ) => ({
        csv: text,
        version: report.version,
        previewHash: report.previewHash,
        operationId,
      });
      const e = await exam(2),
        path = `examinations/${e.id}/candidate-import`,
        text = csv([0, "E-01"], [1, "E-02"]);
      await request(server)
        .post(`/api/${path}/preview`)
        .set("Origin", origin)
        .send({ csv: text })
        .expect(401);
      await post(`${path}/preview`, { csv: text }, examiner).expect(403);
      await post(`${path}/commit`, { csv: text }, examiner).expect(403);
      await post(`${path}/preview`, { csv: text, unknown: true }).expect(400);
      await post(`examinations/${randomUUID()}/candidate-import/preview`, {
        csv: text,
      }).expect(404);
      await request(server)
        .post(`/api/${path}/preview`)
        .set("Origin", "https://untrusted.test")
        .set("Cookie", cookie)
        .send({ csv: text })
        .expect(403);
      const invalid = await preview(
        e,
        csv([3, "E-03"], [4, "E-04"], [5, "E-05"]),
      );
      assert.equal(invalid.ready, false);
      assert(
        invalid.rows[0].errors.some((s: string) => s.includes("programme")),
      );
      assert(invalid.rows[1].errors.some((s: string) => s.includes("session")));
      assert(
        invalid.rows[2].errors.some((s: string) => s.includes("inactive")),
      );
      const missing = await preview(
        e,
        "matricNumber,examinationNumber\nMISSING/001,E-01",
      );
      assert.equal(missing.ready, false);
      assert(
        missing.rows[0].errors.some((s: string) =>
          s.includes("not registered"),
        ),
      );
      for (const duplicate of [
        csv([0, "E-01"], [0, "E-02"]),
        csv([0, "E-01"], [1, "E-01"]),
      ]) {
        const r = await preview(e, duplicate);
        assert.equal(r.ready, false);
        assert(
          r.rows.every((x: any) =>
            x.errors.some((s: string) => s.includes("duplicated")),
          ),
        );
        await post(`${path}/commit`, payload(r, duplicate)).expect(400);
      }
      const over = await preview(e, csv([0, "E-01"], [1, "E-02"], [2, "E-03"]));
      assert.equal(over.ready, false);
      assert(over.errors[0].includes("Capacity"));
      const report = await preview(e, text);
      assert.equal(report.ready, true);
      assert.equal(report.current, 0);
      assert.equal(
        (
          await pool.query(
            "SELECT count(*) AS n FROM candidate_enrolments WHERE examination_id=$1",
            [e.id],
          )
        ).rows[0].n,
        "0",
      );
      await post(`${path}/commit`, {
        ...payload(report, text),
        csv: text + "\n",
      }).expect(409);
      const requestBody = payload(report, text);
      const results = await Promise.all([
        post(`${path}/commit`, requestBody),
        post(`${path}/commit`, requestBody),
      ]);
      assert(results.every((r) => r.status === 200));
      assert.deepEqual(results[0].body, results[1].body);
      assert.equal(results[0].body.assigned, 2);
      assert.equal(
        (
          await pool.query(
            "SELECT count(*) AS n FROM audit_events WHERE action='CANDIDATE_ASSIGNED' AND details->>'importId'=$1",
            [requestBody.operationId],
          )
        ).rows[0].n,
        "2",
      );
      await assert.rejects(
        pool.query("UPDATE enrolment_imports SET receipt='{}' WHERE id=$1", [
          requestBody.operationId,
        ]),
      );
      assert.equal((await preview(e, text)).ready, false);
      await pool.query(
        "UPDATE candidate_enrolments SET active=false WHERE examination_id=$1 AND candidate_id=$2",
        [e.id, candidates[0].id],
      );
      const reserved = await preview(e, csv([2, "E-01"]));
      assert(
        reserved.rows[0].errors.some((s: string) => s.includes("reserved")),
      );
      const reactivate = csv([0, "E-01"]),
        reactReport = await preview(e, reactivate);
      assert.equal(reactReport.ready, true);
      assert.equal(reactReport.rows[0].reactivating, true);
      const reactivated = (
        await post(`${path}/commit`, payload(reactReport, reactivate)).expect(
          200,
        )
      ).body;
      assert.equal(reactivated.reactivated, 1);
      await pool.query(
        "UPDATE examinations SET status='ACTIVE',version=version+1 WHERE id=$1",
        [e.id],
      );
      await post(`${path}/commit`, requestBody).expect(200);
      await post(`${path}/preview`, { csv: text }).expect(409);
      await post(`${path}/commit`, payload(report, text)).expect(409);
      const other = await exam();
      await post(
        `examinations/${other.id}/candidate-import/commit`,
        requestBody,
      ).expect(409);
      const changed = await exam(),
        changedCsv = csv([0, "CHANGE-01"]),
        changedReport = await preview(changed, changedCsv);
      await pool.query(
        "UPDATE examinations SET version=version+1 WHERE id=$1",
        [changed.id],
      );
      await post(
        `examinations/${changed.id}/candidate-import/commit`,
        payload(changedReport, changedCsv),
      ).expect(409);
      const raceExam = await exam(1),
        raceCsv = csv([0, "RACE-01"]),
        raceReport = await preview(raceExam, raceCsv);
      const race = await Promise.all([
        post(
          `examinations/${raceExam.id}/candidate-import/commit`,
          payload(raceReport, raceCsv),
        ),
        post(`examinations/${raceExam.id}/candidates`, {
          candidateId: candidates[1].id,
          examinationNumber: "RACE-02",
        }),
      ]);
      assert.equal(race.filter((r) => [200, 201].includes(r.status)).length, 1);
      assert.equal(
        (
          await pool.query(
            "SELECT count(*) AS n FROM candidate_enrolments WHERE examination_id=$1 AND active",
            [raceExam.id],
          )
        ).rows[0].n,
        "1",
      );
      const failExam = await exam(),
        failCsv = csv([0, "FAIL-01"], [1, "FAIL-02"]),
        failReport = await preview(failExam, failCsv),
        failPayload = payload(failReport, failCsv);
      await pool.query(
        "CREATE FUNCTION reject_enrol_import_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='CANDIDATE_ASSIGNMENTS_IMPORTED' THEN RAISE EXCEPTION 'enrol import audit test'; END IF; RETURN NEW; END $$; CREATE TRIGGER reject_enrol_import_test BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_enrol_import_test()",
      );
      try {
        await post(
          `examinations/${failExam.id}/candidate-import/commit`,
          failPayload,
        ).expect(500);
        assert.equal(
          (
            await pool.query(
              "SELECT count(*) AS n FROM candidate_enrolments WHERE examination_id=$1",
              [failExam.id],
            )
          ).rows[0].n,
          "0",
        );
        assert.equal(
          (
            await pool.query(
              "SELECT count(*) AS n FROM audit_events WHERE details->>'importId'=$1",
              [failPayload.operationId],
            )
          ).rows[0].n,
          "0",
        );
        assert.equal(
          (
            await pool.query(
              "SELECT count(*) AS n FROM enrolment_imports WHERE id=$1",
              [failPayload.operationId],
            )
          ).rows[0].n,
          "0",
        );
      } finally {
        await pool.query(
          "DROP TRIGGER reject_enrol_import_test ON audit_events; DROP FUNCTION reject_enrol_import_test()",
        );
      }
      await pool.query("UPDATE users SET active=false WHERE id=$1", [admin]);
      await post(`examinations/${other.id}/candidate-import/preview`, {
        csv: text,
      }).expect(401);
    } finally {
      await app.close();
      await pool.end();
    }
  },
);
