import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import { migrate } from "../scripts/migrate";
import { hashPassword } from "../apps/api/src/security";
import { createApp } from "../apps/api/src/bootstrap";
test(
  "PostgreSQL: controlled marking, private drafts, retry receipts, immutable submissions and close checks",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.APP_ORIGIN = "http://localhost:3000";
    process.env.NODE_ENV = "test";
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await migrate(pool);
    const suffix = randomBytes(4).toString("hex"),
      password = `Marking-${randomBytes(10).toString("hex")}`,
      username = `marking-admin-${suffix}`;
    const adminId = randomUUID();
    await pool.query(
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,'Marking administrator',$3,'EXAM_ADMIN')",
      [adminId, username, await hashPassword(password)],
    );
    const app = await createApp();
    try {
      const server = app.getHttpServer(),
        origin = "http://localhost:3000";
      const signIn = async (name: string) => {
        const r = await request(server)
          .post("/api/auth/login")
          .set("Origin", origin)
          .send({ username: name, password })
          .expect(200);
        return r.headers["set-cookie"][0].split(";")[0];
      };
      const adminCookie = await signIn(username);
      const post = (path: string, body: unknown, cookie = adminCookie) =>
        request(server)
          .post(`/api/${path}`)
          .set("Origin", origin)
          .set("Cookie", cookie)
          .send(body);
      const put = (path: string, body: unknown, cookie: string) =>
        request(server)
          .put(`/api/${path}`)
          .set("Origin", origin)
          .set("Cookie", cookie)
          .send(body);
      const get = (path: string, cookie = adminCookie) =>
        request(server).get(`/api/${path}`).set("Cookie", cookie);
      const examBody = {
        title: `Marking ${suffix}`,
        programmeCode: "NURSING",
        academicSession: "2026/2027",
        markingMode: "DUAL",
      };
      const exam = (await post("examinations", examBody).expect(201)).body;
      const control = (
        action: string,
        version: number,
        operationId = randomUUID(),
        extra = {},
      ) => ({
        action,
        version,
        operationId,
        reason: "Automated integrity verification",
        ...extra,
      });
      await post(
        `examinations/${exam.id}/marking/control`,
        control("OPEN", 1),
      ).expect(409);
      const candidateBody = {
        fullName: "Marking candidate",
        matricNumber: `NUR/M/${suffix}`,
        programmeCode: "NURSING",
        level: "300",
        academicSession: "2026/2027",
      };
      const candidate = (await post("candidates", candidateBody).expect(201))
        .body;
      const outsider = (
        await post("candidates", {
          ...candidateBody,
          matricNumber: `NUR/M/${suffix}/OUT`,
        }).expect(201)
      ).body;
      await post(`examinations/${exam.id}/candidates`, {
        candidateId: candidate.id,
        examinationNumber: `MK/${suffix}`,
      }).expect(201);
      const secondCandidate = (
        await post("candidates", {
          ...candidateBody,
          fullName: "Second marking candidate",
          matricNumber: `NUR/M/${suffix}/SECOND`,
        }).expect(201)
      ).body;
      await post(`examinations/${exam.id}/candidates`, {
        candidateId: secondCandidate.id,
        examinationNumber: `MK/${suffix}/SECOND`,
      }).expect(201);
      const examinerIds: string[] = [],
        cookies: string[] = [];
      for (let i = 0; i < 3; i++) {
        const name = `marking-examiner-${suffix}-${i}`;
        const row = (
          await post("examiners", {
            displayName: `Marking examiner ${i}`,
            username: name,
            password,
          }).expect(201)
        ).body;
        examinerIds.push(row.id);
        cookies.push(await signIn(name));
        if (i < 2)
          await post(`examinations/${exam.id}/examiners`, {
            examinerId: row.id,
          }).expect(201);
      }
      const station = (
        await post(`examinations/${exam.id}/stations`, {
          code: "MARK-01",
          name: "Clinical marking",
          maximumMark: 40,
          stationType: "ASSESSED",
          position: 1,
          durationSeconds: 600,
          candidateInstructions: "Explain to the patient",
          examinerInstructions: "Observe independently",
          competencies: "Patient safety",
          weight: 1,
          criteria: [
            {
              label: "Verify identity",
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
        }).expect(201)
      ).body;
      for (const examinerId of examinerIds.slice(0, 2))
        await post(`stations/${station.id}/examiners`, { examinerId }).expect(
          201,
        );
      const additionalProcedures: any[] = [];
      for (let position = 2; position <= 6; position++) {
        const procedure = position % 2 === 1;
        const aux = (
          await post(`examinations/${exam.id}/stations`, {
            code: `AUX-${position}`,
            name: `Auxiliary station ${position}`,
            position,
            durationSeconds: 600,
            stationType: procedure ? "ASSESSED" : "QUESTION",
            candidateInstructions: "Complete this station",
            examinerInstructions: procedure ? "Observe the step" : "",
            competencies: "Care",
            weight: procedure ? 1 : 0,
            criteria: procedure
              ? [
                  {
                    label: "Completes the step",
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
        if (procedure) {
          additionalProcedures.push(aux);
          await post(`stations/${aux.id}/examiners`, {
            examinerId: examinerIds[0],
          }).expect(201);
        }
      }
      const path = `examiner/stations/${station.id}/candidates/${candidate.id}/assessment`;
      const secondPath = `examiner/stations/${station.id}/candidates/${secondCandidate.id}/assessment`;
      const partial = [{ criterionId: station.criteria[0].id, score: 1 }],
        complete = [
          { criterionId: station.criteria[0].id, score: 0 },
          { criterionId: station.criteria[1].id, score: 4 },
        ];
      const payload = (
        version: number,
        scores = partial,
        operationId = randomUUID(),
      ) => ({
        version,
        stationVersion: station.version,
        operationId,
        scores,
        comment: "",
      });
      await request(server).get(`/api/${path}`).expect(401);
      await get(path).expect(403);
      await get(path, cookies[2]).expect(404);
      await get(
        `examiner/stations/${station.id}/candidates/${outsider.id}/assessment`,
        cookies[0],
      ).expect(404);
      assert.equal(
        (await get(path, cookies[0]).expect(200)).body.canEdit,
        false,
      );
      await put(path, payload(0), cookies[0]).expect(409);
      const open = control("OPEN", 1, randomUUID(), { allowComments: false });
      const opened = (
        await post(`examinations/${exam.id}/marking/control`, open).expect(200)
      ).body;
      assert.equal(opened.exam.status, "ACTIVE");
      assert.equal(opened.candidateDeliveryAvailable, true);
      assert.deepEqual(
        (
          await post(`examinations/${exam.id}/marking/control`, open).expect(
            200,
          )
        ).body,
        opened,
      );
      await post(`examinations/${exam.id}/marking/control`, {
        ...open,
        reason: "Changed request",
      }).expect(409);
      await post(
        `examinations/${exam.id}/marking/control`,
        control("PAUSE", 2),
        cookies[0],
      ).expect(403);
      assert.equal(
        (await get(path, cookies[0]).expect(200)).body.canEdit,
        true,
      );
      await put(
        path,
        { ...payload(0), examinerId: examinerIds[1] },
        cookies[0],
      ).expect(400);
      await put(
        path,
        { ...payload(0), stationVersion: 999 },
        cookies[0],
      ).expect(409);
      await put(
        path,
        { ...payload(0), comment: "Not permitted" },
        cookies[0],
      ).expect(400);
      for (const scores of [
        [{ ...partial[0], score: 2 }],
        [partial[0], partial[0]],
        [{ ...partial[0], score: 0.5 }],
        [{ criterionId: randomUUID(), score: 1 }],
      ])
        await put(path, payload(0, scores), cookies[0]).expect(400);
      const first = payload(0);
      const duplicates = await Promise.all([
        put(path, first, cookies[0]),
        put(path, first, cookies[0]),
      ]);
      assert.deepEqual(
        duplicates.map((r) => r.status),
        [200, 200],
      );
      assert.deepEqual(duplicates[0].body, duplicates[1].body);
      let draft = duplicates[0].body.assessment;
      assert.equal(draft.version, 1);
      assert.equal(draft.status, "DRAFT");
      assert.equal(draft.calculation, null);
      assert.equal(
        (
          await pool.query(
            "SELECT id FROM assessments WHERE station_id=$1 AND examiner_id=$2",
            [station.id, examinerIds[0]],
          )
        ).rowCount,
        1,
      );
      await put(path, { ...first, scores: complete }, cookies[0]).expect(409);
      await put(path, payload(0), cookies[0]).expect(409);
      await assert.rejects(
        pool.query(
          "UPDATE assessments SET candidate_snapshot='{}',version=version+1 WHERE id=$1",
          [draft.id],
        ),
        /immutable/,
      );
      const race = await Promise.all([
        put(path, payload(1, complete), cookies[0]),
        put(path, payload(1, partial), cookies[0]),
      ]);
      assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
      draft = race.find((r) => r.status === 200)!.body.assessment;
      assert.equal(draft.version, 2);
      const pause = control("PAUSE", 2);
      await post(`examinations/${exam.id}/marking/control`, pause).expect(200);
      await put(path, payload(2), cookies[0]).expect(409);
      assert.equal(
        (await get(path, cookies[0]).expect(200)).body.canEdit,
        false,
      );
      // A lost response can be recovered while paused, without making a new write.
      assert.equal(
        (await put(path, first, cookies[0]).expect(200)).body.assessment
          .version,
        1,
      );
      assert.equal(
        (await get(path, cookies[0]).expect(200)).body.assessment.version,
        2,
      );
      await post(
        `examinations/${exam.id}/marking/control`,
        control("RESUME", 3),
      ).expect(200);
      assert.equal(
        (await get(path, cookies[1]).expect(200)).body.assessment,
        null,
      );
      await post(`${path}/submit`, payload(2), cookies[0]).expect(400);
      const submit = payload(2, complete);
      const submissions = await Promise.all([
        post(`${path}/submit`, submit, cookies[0]),
        post(`${path}/submit`, submit, cookies[0]),
      ]);
      assert.deepEqual(
        submissions.map((r) => r.status),
        [200, 200],
      );
      assert.deepEqual(submissions[0].body, submissions[1].body);
      const submitted = submissions[0].body.assessment;
      assert.equal(submitted.version, 3);
      assert.equal(submitted.status, "SUBMITTED");
      assert.equal(submitted.calculation.percentage, 75);
      assert.equal(submitted.calculation.score, 30);
      assert.equal(submitted.calculation.maximumScore, 40);
      assert.equal(submitted.calculation.criticalFail, true);
      assert.equal(submitted.calculation.published, false);
      assert.equal(submitted.candidate.fullName, candidateBody.fullName);
      await put(path, payload(3), cookies[0]).expect(409);
      await post(`${path}/submit`, payload(3, complete), cookies[0]).expect(
        409,
      );
      await assert.rejects(
        pool.query("UPDATE assessments SET scores='[]' WHERE id=$1", [
          submitted.id,
        ]),
        /immutable/,
      );
      await assert.rejects(
        pool.query("DELETE FROM assessments WHERE id=$1", [submitted.id]),
        /cannot be deleted/,
      );
      await post(
        `examinations/${exam.id}/marking/control`,
        control("CLOSE", 4),
      ).expect(409);
      await pool.query(
        `CREATE FUNCTION test_assessment_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='ASSESSMENT_DRAFT_SAVED' THEN RAISE EXCEPTION 'assessment audit test failure'; END IF; RETURN NEW; END $$`,
      );
      await pool.query(
        "CREATE TRIGGER test_assessment_audit_failure BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION test_assessment_audit_failure()",
      );
      const failedSave = payload(0);
      try {
        await put(secondPath, failedSave, cookies[1]).expect(500);
        assert.equal(
          (await get(secondPath, cookies[1]).expect(200)).body.assessment,
          null,
        );
        assert.equal(
          (
            await pool.query(
              "SELECT operation_id FROM marking_operations WHERE actor_id=$1 AND operation_id=$2",
              [examinerIds[1], failedSave.operationId],
            )
          ).rowCount,
          0,
        );
      } finally {
        await pool.query(
          "DROP TRIGGER test_assessment_audit_failure ON audit_events",
        );
        await pool.query("DROP FUNCTION test_assessment_audit_failure()");
      }
      const secondScores = complete.map((s) => ({
        ...s,
        score: s.criterionId === station.criteria[0].id ? 1 : 4,
      }));
      await post(`${path}/submit`, payload(0, secondScores), cookies[1]).expect(
        409,
      );
      assert.equal(
        (await get(path, cookies[1]).expect(200)).body.canEdit,
        false,
      );
      const poolRace = await Promise.all([
        post(`${secondPath}/submit`, payload(0, secondScores), cookies[0]),
        post(`${secondPath}/submit`, payload(0, secondScores), cookies[1]),
      ]);
      assert.deepEqual(poolRace.map((r) => r.status).sort(), [200, 409]);
      const second = poolRace.find((r) => r.status === 200)!.body.assessment;
      assert.equal(second.calculation.percentage, 100);
      assert.equal(second.calculation.criticalFail, false);
      assert.notEqual(second.id, submitted.id);
      const own = (await get(path, cookies[0]).expect(200)).body;
      assert.equal(own.assessment.calculation.percentage, 75);
      assert.equal(own.canEdit, false);
      const overview = (
        await get(`examinations/${exam.id}/marking`).expect(200)
      ).body;
      assert.equal(overview.expected, 6);
      assert.equal(overview.submitted, 2);
      assert.equal(overview.drafts, 0);
      assert.equal(overview.stations[0].scores, undefined);
      const results = (
        await get(`examinations/${exam.id}/results-overview`).expect(200)
      ).body;
      assert.equal(results.summary.marksComplete, 0);
      const candidateResult = results.candidates[0];
      assert.equal(candidateResult.moderationRequired, false);
      assert.equal(candidateResult.criticalReview, true);
      assert.equal(candidateResult.procedures[0].expected, 1);
      assert.deepEqual(
        candidateResult.procedures[0].submitted
          .map((a: any) => a.percentage)
          .sort(),
        [75],
      );
      assert.equal(candidateResult.missingProcedureSubmissions, 2);
      assert.equal(candidateResult.questionTotal.expected, 3);
      assert(!JSON.stringify(results).includes("scores"));
      assert.equal(results.official, false);
      const report = await post(`examinations/${exam.id}/results-report`, {
        format: "STATIONS",
      }).expect(200);
      assert(report.text.includes('"75"'));
      assert(report.text.includes('"100"'));
      assert.equal(report.text.split('"PROCEDURE_SUBMITTED"').length - 1, 2);
      assert(!report.text.includes("failedCriticalCriteria"));

      for (const aux of additionalProcedures)
        for (const student of [candidate, secondCandidate]) {
          await post(
            `examiner/stations/${aux.id}/candidates/${student.id}/assessment/submit`,
            {
              version: 0,
              stationVersion: aux.version,
              operationId: randomUUID(),
              scores: aux.criteria.map((c: any) => ({
                criterionId: c.id,
                score: 1,
              })),
              comment: "",
            },
            cookies[0],
          ).expect(200);
        }
      const close = control("CLOSE", 4);
      const closed = (
        await post(`examinations/${exam.id}/marking/control`, close).expect(200)
      ).body;
      assert.equal(closed.exam.status, "COMPLETED");
      assert.equal(closed.exam.version, 5);
      assert.deepEqual(
        (
          await post(`examinations/${exam.id}/marking/control`, close).expect(
            200,
          )
        ).body,
        closed,
      );
      assert.deepEqual(
        (await post(`${path}/submit`, submit, cookies[0]).expect(200)).body
          .assessment,
        submitted,
      );
      await put(path, payload(3), cookies[0]).expect(409);
      await post(
        `examinations/${exam.id}/marking/control`,
        control("OPEN", 5),
      ).expect(409);
      await post(
        `examinations/${exam.id}/marking/control`,
        control("RESUME", 5),
      ).expect(409);
      await request(server)
        .patch(`/api/examiners/${examinerIds[0]}`)
        .set("Origin", origin)
        .set("Cookie", adminCookie)
        .send({ active: false })
        .expect(200);
      await post(`${path}/submit`, submit, cookies[0]).expect(401);
      assert.equal(
        (
          await pool.query(
            "SELECT id FROM audit_events WHERE actor_id=$1 AND action='MARKING_OPEN' AND entity_id=$2",
            [adminId, exam.id],
          )
        ).rowCount,
        1,
      );
      assert.equal(
        (
          await pool.query(
            "SELECT id FROM audit_events WHERE details->>'examinationId'=$1 AND action='ASSESSMENT_SUBMITTED'",
            [exam.id],
          )
        ).rowCount,
        6,
      );
    } finally {
      await app.close();
      await pool.end();
    }
  },
);
