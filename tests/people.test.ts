import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import { migrate } from "../scripts/migrate";
import { hashPassword } from "../apps/api/src/security";
import { createApp } from "../apps/api/src/bootstrap";
test(
  "PostgreSQL: candidate and examiner registration, assignment integrity, concurrent capacity and revocation",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.APP_ORIGIN = "http://localhost:3000";
    process.env.NODE_ENV = "test";
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await migrate(pool);
    const suffix = randomBytes(5).toString("hex"),
      password = `Test-${randomBytes(12).toString("hex")}`,
      username = `people-admin-${suffix}`;
    const adminId = randomUUID();
    await pool.query(
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,'Examination administrator',$3,'EXAM_ADMIN')",
      [adminId, username, await hashPassword(password)],
    );
    const app = await createApp();
    try {
      const server = app.getHttpServer();
      const origin = "http://localhost:3000";
      const login = await request(server)
        .post("/api/auth/login")
        .set("Origin", origin)
        .send({ username, password })
        .expect(200);
      const cookie = login.headers["set-cookie"][0].split(";")[0];
      const post = (path: string, data: unknown, cookieValue = cookie) =>
        request(server)
          .post(`/api/${path}`)
          .set("Origin", origin)
          .set("Cookie", cookieValue)
          .send(data);
      const patch = (path: string, data: unknown) =>
        request(server)
          .patch(`/api/${path}`)
          .set("Origin", origin)
          .set("Cookie", cookie)
          .send(data);
      const get = (path: string, cookieValue = cookie) =>
        request(server).get(`/api/${path}`).set("Cookie", cookieValue);
      const remove = (path: string) =>
        request(server)
          .delete(`/api/${path}`)
          .set("Origin", origin)
          .set("Cookie", cookie);
      await request(server).get("/api/candidates").expect(401);
      await get("audit").expect(403);
      const candidate = {
        fullName: "Ada Okafor",
        matricNumber: `nu/${suffix}`,
        programmeCode: "NURSING",
        level: "300",
        academicSession: "2026/2027",
      };
      await post("candidates", { ...candidate, role: "SUPER_ADMIN" }).expect(
        400,
      );
      await post("candidates", {
        ...candidate,
        academicSession: "2026/2028",
      }).expect(400);
      const created = await post("candidates", candidate).expect(201);
      const candidateId = created.body.id;
      assert.equal(
        created.body.matric_number,
        candidate.matricNumber.toUpperCase(),
      );
      await post("candidates", {
        ...candidate,
        matricNumber: candidate.matricNumber.toUpperCase(),
      }).expect(409);
      await patch(`candidates/${candidateId}`, {
        ...candidate,
        fullName: "Ada Okafor Updated",
        active: true,
        version: 1,
      }).expect(200);
      await patch(`candidates/${candidateId}`, {
        ...candidate,
        active: true,
        version: 1,
      }).expect(409);
      const second = await post("candidates", {
        ...candidate,
        matricNumber: `NU/${suffix}/B`,
        fullName: "Bola Ade",
      }).expect(201);
      const midwife = await post("candidates", {
        ...candidate,
        matricNumber: `MW/${suffix}`,
        programmeCode: "MIDWIFERY",
      }).expect(201);
      const wrongSession = await post("candidates", {
        ...candidate,
        matricNumber: `NU/${suffix}/OLD`,
        academicSession: "2025/2026",
      }).expect(201);
      const examination = {
        title: `Nursing ${suffix}`,
        programmeCode: "NURSING",
        academicSession: "2026/2027",
        markingMode: "DUAL",
        candidateCapacity: 1,
      };
      const saved = await post("examinations", examination).expect(201);
      const examId = saved.body.id;
      await post(`examinations/${examId}/candidates`, {
        candidateId: midwife.body.id,
        examinationNumber: "MW01",
      }).expect(409);
      await post(`examinations/${examId}/candidates`, {
        candidateId: wrongSession.body.id,
        examinationNumber: "OLD01",
      }).expect(409);
      await post("examinations/not-a-uuid/candidates", {
        candidateId,
        examinationNumber: "NU01",
      }).expect(400);
      // Two competing requests for the last place must never overfill capacity.
      const attempts = await Promise.all([
        post(`examinations/${examId}/candidates`, {
          candidateId,
          examinationNumber: "NU01",
        }),
        post(`examinations/${examId}/candidates`, {
          candidateId: second.body.id,
          examinationNumber: "NU02",
        }),
      ]);
      assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 409]);
      let roster = await get(`examinations/${examId}/people`).expect(200);
      assert.equal(roster.body.candidates.length, 1);
      const winner = roster.body.candidates[0];
      await post(`examinations/${examId}/candidates`, {
        candidateId: winner.id,
        examinationNumber: "NU03",
      }).expect(409);
      const winnerConfig =
        winner.id === candidateId
          ? { ...candidate, version: 2 }
          : { ...candidate, matricNumber: `NU/${suffix}/B`, version: 1 };
      await patch(`candidates/${winner.id}`, {
        ...winnerConfig,
        programmeCode: "MIDWIFERY",
        active: true,
      }).expect(409);
      await remove(`examinations/${examId}/candidates/${winner.id}`).expect(
        200,
      );
      await patch(`candidates/${winner.id}`, {
        ...winnerConfig,
        active: false,
      }).expect(200);
      await post(`examinations/${examId}/candidates`, {
        candidateId: winner.id,
        examinationNumber: "NU04",
      }).expect(409);
      await patch(`candidates/${winner.id}`, {
        ...winnerConfig,
        version: winnerConfig.version + 1,
        active: true,
      }).expect(200);
      await post(`examinations/${examId}/candidates`, {
        candidateId: winner.id,
        examinationNumber: winner.examination_number,
      }).expect(201);
      const examiner = {
        displayName: "Examiner A",
        username: `examiner-${suffix}`,
        password,
      };
      await post("examiners", { ...examiner, role: "SUPER_ADMIN" }).expect(400);
      await post("examiners", { ...examiner, password: "short" }).expect(400);
      const examinerResponse = await post("examiners", examiner).expect(201);
      const examinerId = examinerResponse.body.id;
      assert.equal(examinerResponse.body.password_hash, undefined);
      assert.equal(examinerResponse.body.password, undefined);
      await post("examiners", {
        ...examiner,
        username: examiner.username.toUpperCase(),
      }).expect(409);
      const examinerLogin = await request(server)
        .post("/api/auth/login")
        .set("Origin", origin)
        .send({ username: examiner.username, password })
        .expect(200);
      const examinerCookie =
        examinerLogin.headers["set-cookie"][0].split(";")[0];
      await get("candidates", examinerCookie).expect(403);
      await get("examiners", examinerCookie).expect(403);
      await get(`examinations/${examId}/people`, examinerCookie).expect(403);
      await post("candidates", candidate, examinerCookie).expect(403);
      assert.equal(
        (await get("examiner/examinations", examinerCookie).expect(200)).body
          .length,
        0,
      );
      await post(`examinations/${examId}/examiners`, {
        examinerId: adminId,
      }).expect(404);
      await post(`examinations/${examId}/examiners`, { examinerId }).expect(
        201,
      );
      await post(`examinations/${examId}/examiners`, { examinerId }).expect(
        409,
      );
      const own = await get("examiner/examinations", examinerCookie).expect(
        200,
      );
      assert.deepEqual(
        own.body.map((e: { id: string }) => e.id),
        [examId],
      );
      assert.equal(own.body[0].created_by, undefined);
      await patch(`examiners/${adminId}`, { active: false }).expect(404);
      await patch(`examiners/${examinerId}`, { active: false }).expect(200);
      await get("auth/me", examinerCookie).expect(401);
      await request(server)
        .post("/api/auth/login")
        .set("Origin", origin)
        .send({ username: examiner.username, password })
        .expect(401);
      await remove(`examinations/${examId}/examiners/${examinerId}`).expect(
        200,
      );
      await post(`examinations/${examId}/examiners`, { examinerId }).expect(
        409,
      );
      await patch(`examiners/${examinerId}`, { active: true }).expect(200);
      await post(`examinations/${examId}/examiners`, { examinerId }).expect(
        201,
      );
      await pool.query(
        "UPDATE examinations SET status='SCHEDULED' WHERE id=$1",
        [examId],
      );
      await remove(`examinations/${examId}/candidates/${winner.id}`).expect(
        409,
      );
      await remove(`examinations/${examId}/examiners/${examinerId}`).expect(
        409,
      );
      await post(`examinations/${examId}/examiners`, { examinerId }).expect(
        409,
      );
      const audit = await pool.query(
        "SELECT action,details FROM audit_events WHERE actor_id=$1",
        [adminId],
      );
      assert(audit.rows.some((r) => r.action === "CANDIDATE_ASSIGNED"));
      assert(audit.rows.some((r) => r.action === "EXAMINER_STATUS_CHANGED"));
      assert(!JSON.stringify(audit.rows).includes(password));
      roster = await get(`examinations/${examId}/people`).expect(200);
      assert.equal(roster.body.examiners.length, 1);
    } finally {
      await app.close();
      await pool.end();
    }
  },
);
