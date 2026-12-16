import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import { migrate } from "../scripts/migrate";
import { hashPassword } from "../apps/api/src/security";
import { createApp } from "../apps/api/src/bootstrap";
test(
  "PostgreSQL: station revisions, checklist integrity, allocation limits and examiner isolation",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.APP_ORIGIN = "http://localhost:3000";
    process.env.NODE_ENV = "test";
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await migrate(pool);
    const suffix = randomBytes(4).toString("hex"),
      password = `Station-${randomBytes(10).toString("hex")}`,
      username = `station-admin-${suffix}`;
    await pool.query(
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,'Station administrator',$3,'EXAM_ADMIN')",
      [randomUUID(), username, await hashPassword(password)],
    );
    const app = await createApp();
    try {
      const server = app.getHttpServer(),
        origin = "http://localhost:3000";
      const auth = await request(server)
        .post("/api/auth/login")
        .set("Origin", origin)
        .send({ username, password })
        .expect(200);
      const cookie = auth.headers["set-cookie"][0].split(";")[0];
      const post = (path: string, body: unknown, cookieValue = cookie) =>
        request(server)
          .post(`/api/${path}`)
          .set("Origin", origin)
          .set("Cookie", cookieValue)
          .send(body);
      const patch = (path: string, body: unknown) =>
        request(server)
          .patch(`/api/${path}`)
          .set("Origin", origin)
          .set("Cookie", cookie)
          .send(body);
      const get = (path: string, cookieValue = cookie) =>
        request(server).get(`/api/${path}`).set("Cookie", cookieValue);
      const remove = (path: string) =>
        request(server)
          .delete(`/api/${path}`)
          .set("Origin", origin)
          .set("Cookie", cookie);
      const examBody = {
        title: `Stations ${suffix}`,
        programmeCode: "NURSING",
        academicSession: "2026/2027",
        markingMode: "DUAL",
      };
      const exam = (await post("examinations", examBody).expect(201)).body;
      const config = {
        code: "nur-01",
        name: "Medication administration",
        stationType: "ASSESSED",
        position: 1,
        durationSeconds: 600,
        candidateInstructions: "Explain the medication.",
        examinerInstructions: "Confidential clinical checklist instructions",
        competencies: "Medication safety",
        weight: 2,
        criteria: [
          {
            label: "Confirm identity",
            kind: "BINARY",
            maxScore: 1,
            weight: 1,
            criticalFail: true,
            criticalThreshold: 0,
          },
          {
            label: "Explain procedure",
            kind: "RATING",
            maxScore: 4,
            weight: 3,
            criticalFail: false,
            criticalThreshold: 0,
          },
        ],
      };
      await request(server)
        .get(`/api/examinations/${exam.id}/stations`)
        .expect(401);
      await post(`examinations/${exam.id}/stations`, {
        ...config,
        durationSeconds: 0,
      }).expect(400);
      const unconfiguredExam = (
        await post("examinations", {
          ...examBody,
          title: `Unconfigured ${suffix}`,
        }).expect(201)
      ).body;
      const emptyStation = (
        await post(`examinations/${unconfiguredExam.id}/stations`, {
          ...config,
          criteria: [],
        }).expect(201)
      ).body;
      assert.equal(emptyStation.criteria.length, 0);
      assert.equal(emptyStation.examiners.length, 0);
      const shellPath = `examinations/${unconfiguredExam.id}/stations/shell`;
      const basicQuestion = {
        code: "SHELL-Q2",
        name: "Question shell",
        stationType: "QUESTION",
        position: 2,
      };
      const shell = (await post(shellPath, basicQuestion).expect(201)).body;
      assert.equal(shell.mcq, null);
      assert.equal(shell.candidate_instructions, "");
      assert.equal(shell.criteria.length, 0);
      await post(shellPath, basicQuestion).expect(409);
      await post(shellPath, {
        ...basicQuestion,
        code: "BAD",
        stationType: "ASSESSED",
      }).expect(400);
      await post(shellPath, { ...basicQuestion, durationSeconds: 60 }).expect(
        400,
      );

      const unfinished = (
        await get(
          `examinations/${unconfiguredExam.id}/station-readiness`,
        ).expect(200)
      ).body;
      assert.equal(unfinished.configurationComplete, false);
      assert(
        unfinished.blockers.some((b: string) =>
          b.includes("checklist is missing"),
        ),
      );
      const denied = await post(
        `examinations/${unconfiguredExam.id}/marking/control`,
        {
          action: "OPEN",
          reason: "Verify incomplete checklist guard",
          version: unconfiguredExam.version,
          operationId: randomUUID(),
        },
      ).expect(409);
      assert(denied.body.message.includes("checklist is missing"));
      let station = (
        await post(`examinations/${exam.id}/stations`, config).expect(201)
      ).body;
      const stationId = station.id;
      assert.equal(station.code, "NUR-01");
      assert.equal(station.criteria.length, 2);
      await post(`examinations/${exam.id}/stations`, {
        ...config,
        position: 3,
        code: "NUR-01",
      }).expect(409);
      await post(`examinations/${exam.id}/stations`, {
        ...config,
        code: "NUR-02",
      }).expect(409);
      const rest = (
        await post(`examinations/${exam.id}/stations`, {
          ...config,
          code: "REST-01",
          name: "Rest break",
          stationType: "QUESTION",
          position: 2,
          weight: 0,
          criteria: [],
          mcq: {
            options: [
              { id: "A", label: "One" },
              { id: "B", label: "Two" },
              { id: "C", label: "Three" },
              { id: "D", label: "Four" },
            ],
            correctOptionId: "A",
            maximumScore: 1,
          },
        }).expect(201)
      ).body;
      const otherExam = (
        await post("examinations", {
          ...examBody,
          title: `Other ${suffix}`,
        }).expect(201)
      ).body;
      const otherStation = (
        await post(`examinations/${otherExam.id}/stations`, config).expect(201)
      ).body;
      const edit = {
        ...config,
        code: station.code,
        criteria: station.criteria,
        version: 1,
        active: true,
      };
      await patch(`stations/${stationId}`, {
        ...edit,
        criteria: [{ ...station.criteria[0], id: otherStation.criteria[0].id }],
      }).expect(409);
      station = (
        await patch(`stations/${stationId}`, {
          ...edit,
          name: "Medication safety revised",
        }).expect(200)
      ).body;
      assert.equal(station.version, 2);
      await patch(`stations/${stationId}`, edit).expect(409);
      const competing = await Promise.all([
        patch(`stations/${stationId}`, {
          ...edit,
          version: 2,
          name: "Revision A",
        }),
        patch(`stations/${stationId}`, {
          ...edit,
          version: 2,
          name: "Revision B",
        }),
      ]);
      assert.deepEqual(competing.map((r) => r.status).sort(), [200, 409]);
      station = competing.find((r) => r.status === 200)!.body;
      const history = (await get(`stations/${stationId}/revisions`).expect(200))
        .body;
      assert.equal(history.length, 3);
      assert.equal(history[2].document.name, config.name);
      assert.equal(history[2].document.criteria[0].label, "Confirm identity");
      await assert.rejects(
        pool.query(
          "UPDATE station_revisions SET document='{}' WHERE station_id=$1",
          [stationId],
        ),
        /append-only/,
      );
      const scores = station.criteria.map(
        (c: { id: string; maxScore: number }, i: number) => ({
          criterionId: c.id,
          score: i ? c.maxScore : 0,
        }),
      );
      const preview = (
        await post(`stations/${stationId}/score-preview`, {
          version: station.version,
          scores,
        }).expect(201)
      ).body;
      assert.equal(preview.percentage, 75);
      assert.equal(preview.criticalFail, true);
      assert.equal(preview.official, false);
      await post(`stations/${stationId}/score-preview`, {
        version: 1,
        scores,
      }).expect(409);
      for (const bad of [
        scores.slice(0, 1),
        [scores[0], scores[0]],
        [{ ...scores[0], score: 2 }, scores[1]],
        [{ ...scores[0], criterionId: randomUUID() }, scores[1]],
      ])
        await post(`stations/${stationId}/score-preview`, {
          version: station.version,
          scores: bad,
        }).expect(400);
      await post(`stations/${rest.id}/score-preview`, {
        version: 1,
        scores: [scores[0]],
      }).expect(409);
      const examinerIds: string[] = [];
      const examinerCookies: string[] = [];
      for (let i = 0; i < 12; i++) {
        const examinerUsername = `station-examiner-${suffix}-${i}`;
        const e = (
          await post("examiners", {
            displayName: `Station examiner ${i}`,
            username: examinerUsername,
            password,
          }).expect(201)
        ).body;
        examinerIds.push(e.id);
        const r = await request(server)
          .post("/api/auth/login")
          .set("Origin", origin)
          .send({ username: examinerUsername, password })
          .expect(200);
        examinerCookies.push(r.headers["set-cookie"][0].split(";")[0]);
      }
      await get(`examinations/${exam.id}/stations`, examinerCookies[0]).expect(
        403,
      );
      await get(`stations/${stationId}/revisions`, examinerCookies[0]).expect(
        403,
      );
      await post(
        `stations/${stationId}/score-preview`,
        { version: station.version, scores },
        examinerCookies[0],
      ).expect(403);
      await post(
        `examinations/${exam.id}/stations`,
        config,
        examinerCookies[0],
      ).expect(403);
      assert.equal(
        (await get("examiner/stations", examinerCookies[0]).expect(200)).body
          .length,
        0,
      );
      await post(`stations/${stationId}/examiners`, {
        examinerId: examinerIds[0],
      }).expect(409);
      for (const examinerId of examinerIds)
        await post(`examinations/${exam.id}/examiners`, { examinerId }).expect(
          201,
        );
      await post(`stations/${rest.id}/examiners`, {
        examinerId: examinerIds[0],
      }).expect(409);
      await post(`stations/${stationId}/examiners`, {
        examinerId: examinerIds[0],
      }).expect(201);
      await post(`stations/${stationId}/examiners`, {
        examinerId: examinerIds[0],
      }).expect(409);
      let ready = (
        await get(`examinations/${exam.id}/station-readiness`).expect(200)
      ).body;
      assert.equal(ready.configurationComplete, false);

      const candidate = (
        await post("candidates", {
          fullName: "Station candidate",
          matricNumber: `NUR/ST/${suffix}`,
          programmeCode: "NURSING",
          level: "300",
          academicSession: "2026/2027",
        }).expect(201)
      ).body;
      await post(`examinations/${exam.id}/candidates`, {
        candidateId: candidate.id,
        examinationNumber: `NUR/${suffix}`,
      }).expect(201);
      await post(`stations/${stationId}/examiners`, {
        examinerId: examinerIds[1],
      }).expect(201);
      await post(`stations/${stationId}/examiners`, {
        examinerId: examinerIds[2],
      }).expect(201);
      for (const examinerId of examinerIds.slice(3))
        await post(`stations/${stationId}/examiners`, { examinerId }).expect(
          201,
        );
      assert.equal(
        (await get(`examinations/${exam.id}/stations`).expect(200)).body.find(
          (s: any) => s.id === stationId,
        ).examiners.length,
        12,
      );
      ready = (
        await get(`examinations/${exam.id}/station-readiness`).expect(200)
      ).body;
      assert.equal(ready.configurationComplete, false);
      assert(ready.blockers.some((s: string) => s.includes("exactly 6")));
      assert.equal(ready.deliveryAvailable, false);
      assert.equal(ready.totalDurationSeconds, 1200);
      const own = (
        await get("examiner/stations", examinerCookies[0]).expect(200)
      ).body;
      assert.deepEqual(
        own.map((s: { id: string }) => s.id),
        [stationId],
      );
      assert.equal(own[0].examiners, undefined);
      assert.equal(own[0].examiner_instructions, config.examinerInstructions);
      assert.equal(
        (await get("examiner/stations", examinerCookies[2]).expect(200)).body
          .length,
        1,
      );
      await remove(
        `examinations/${exam.id}/examiners/${examinerIds[0]}`,
      ).expect(200);
      assert.equal(
        (await get("examiner/stations", examinerCookies[0]).expect(200)).body
          .length,
        0,
      );
      await post(`examinations/${exam.id}/examiners`, {
        examinerId: examinerIds[0],
      }).expect(201);
      assert.equal(
        (await get("examiner/stations", examinerCookies[0]).expect(200)).body
          .length,
        0,
      );
      await post(`stations/${stationId}/examiners`, {
        examinerId: examinerIds[0],
      }).expect(201);
      await patch(`examiners/${examinerIds[1]}`, { active: false }).expect(200);
      assert.equal(
        (await get(`examinations/${exam.id}/station-readiness`).expect(200))
          .body.configurationComplete,
        false,
      );
      await patch(`examiners/${examinerIds[1]}`, { active: true }).expect(200);
      const single = (
        await post("examinations", {
          ...examBody,
          title: `Single ${suffix}`,
          markingMode: "SINGLE",
        }).expect(201)
      ).body;
      const singleStation = (
        await post(`examinations/${single.id}/stations`, config).expect(201)
      ).body;
      for (const examinerId of examinerIds.slice(0, 2))
        await post(`examinations/${single.id}/examiners`, {
          examinerId,
        }).expect(201);
      const allocations = await Promise.all(
        examinerIds
          .slice(0, 2)
          .map((examinerId) =>
            post(`stations/${singleStation.id}/examiners`, { examinerId }),
          ),
      );
      assert.deepEqual(allocations.map((r) => r.status).sort(), [201, 201]);
      station = (
        await patch(`stations/${stationId}`, {
          ...edit,
          version: station.version,
          active: false,
        }).expect(200)
      ).body;
      assert.equal(station.examiners.length, 0);
      assert.equal(
        (
          await get("examiner/stations", examinerCookies[0]).expect(200)
        ).body.filter((s: { id: string }) => s.id === stationId).length,
        0,
      );
      await post(`stations/${stationId}/examiners`, {
        examinerId: examinerIds[0],
      }).expect(409);
      station = (
        await patch(`stations/${stationId}`, {
          ...edit,
          version: station.version,
          active: true,
        }).expect(200)
      ).body;
      assert.equal(station.examiners.length, 0);
      // Inject a failure after configuration and revision insertion: both must roll back.
      await pool.query(
        `CREATE FUNCTION test_reject_station_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='STATION_CREATED' THEN RAISE EXCEPTION 'station audit test failure'; END IF; RETURN NEW; END $$`,
      );
      await pool.query(
        "CREATE TRIGGER test_station_audit_failure BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION test_reject_station_audit()",
      );
      try {
        await post(`examinations/${exam.id}/stations`, {
          ...config,
          code: "ROLLBACK",
          position: 5,
        }).expect(500);
        assert.equal(
          (
            await pool.query(
              "SELECT id FROM stations WHERE examination_id=$1 AND code='ROLLBACK'",
              [exam.id],
            )
          ).rowCount,
          0,
        );
      } finally {
        await pool.query(
          "DROP TRIGGER test_station_audit_failure ON audit_events",
        );
        await pool.query("DROP FUNCTION test_reject_station_audit()");
      }
      await pool.query(
        "UPDATE examinations SET status='SCHEDULED' WHERE id=$1",
        [exam.id],
      );
      await patch(`stations/${stationId}`, {
        ...edit,
        version: station.version,
      }).expect(409);
      await post(`stations/${stationId}/examiners`, {
        examinerId: examinerIds[0],
      }).expect(409);
      await post(`examinations/${exam.id}/stations`, {
        ...config,
        code: "AFTER",
        position: 8,
      }).expect(409);
    } finally {
      await app.close();
      await pool.end();
    }
  },
);
