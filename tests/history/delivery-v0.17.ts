// Historical variable-station/pause/extension integration flow; superseded by circuit.test.ts.
import { csvCell, resultReport } from "../../apps/api/src/result-reports";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID, randomBytes } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import { migrate } from "../../scripts/migrate";
import { hashPassword } from "../../apps/api/src/security";
import { assembleResults } from "../../apps/api/src/results";
import { calculateMcq, mcqSchema } from "../../apps/api/src/mcq";
import { questionReviewInput } from "../../apps/api/src/question-reviews";
import { createApp } from "../../apps/api/src/bootstrap";
import {
  admissionInput,
  candidateActionInput,
  candidateControlInput,
  deliveryLimits,
} from "../../apps/api/src/delivery.schemas";

function parseReport(csv: string) {
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  const source = csv.replace(/^\ufeff/, "");
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"') {
      if (quoted && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if (char === "\r" && !quoted && source[i + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else cell += char;
  }
  assert.equal(quoted, false);
  return rows;
}
test("Working CSV reports preserve Unicode, quoted text and zero versus missing while neutralizing spreadsheet formulas", () => {
  for (const value of [
    "=1+1",
    "+SUM(1,1)",
    "-1+2",
    "@SUM(1,1)",
    "  =1+1",
    "\t=1+1",
    "\r=1+1",
  ]) {
    assert.equal(csvCell(value)[1], String.fromCharCode(39));
  }
  const unicodeName = `Nursing ${String.fromCharCode(0x1ecc)}kafor`;
  assert.deepEqual(parseReport(csvCell(unicodeName) + "\r\n"), [[unicodeName]]);
  const overview = assembleResults(
    {
      id: "exam",
      title: 'Clinical, "OSCE"\nSecond line',
      status: "ACTIVE",
      marking_mode: "SINGLE",
      marking_opened_at: "now",
    },
    [
      {
        id: "c",
        full_name: ' =HYPERLINK("x")',
        examination_number: "E1",
        active: true,
      },
    ],
    [
      {
        id: "q",
        code: "Q1",
        name: "Question",
        station_type: "QUESTION",
        maximum_score: 5,
      },
    ],
    [],
    [],
    [],
  );
  let rows = parseReport(resultReport(overview, "SUMMARY", "report-reference"));
  assert.equal(rows.length, 3);
  assert(rows.every((r) => r.length === rows[0].length));
  assert.equal(
    rows[2][rows[0].indexOf("Candidate name")],
    '\' =HYPERLINK("x")',
  );
  assert.equal(rows[2][rows[0].indexOf("Question marks earned")], "");
  assert.equal(rows[1][1], "WORKING - NOT APPROVED");
  assert.equal(rows[2][4], 'Clinical, "OSCE"\nSecond line');
  rows = parseReport(
    resultReport(
      {
        ...overview,
        candidates: [
          {
            ...overview.candidates[0],
            questionTotal: {
              ...overview.candidates[0].questionTotal,
              earned: 0,
            },
          },
        ],
      },
      "SUMMARY",
      "r",
    ),
  );
  assert.equal(rows[2][rows[0].indexOf("Question marks earned")], "0");
  assert.equal(
    parseReport(resultReport({ ...overview, candidates: [] }, "SUMMARY", "r"))
      .length,
    2,
  );
  const stations = parseReport(resultReport(overview, "STATIONS", "r"));
  assert(stations.every((r) => r.length === stations[0].length));
});

test("Results distinguish missing scores from zero and preserve separate dual Procedure marks", () => {
  const exam = {
    id: "exam",
    title: "Overview",
    status: "ACTIVE",
    marking_mode: "DUAL",
    marking_opened_at: "now",
  };
  const roster = [
    {
      id: "candidate",
      full_name: "Candidate",
      examination_number: "E1",
      active: true,
    },
  ];
  const stations = [
    {
      id: "p",
      code: "P1",
      name: "Procedure",
      station_type: "ASSESSED",
      weight: 2,
    },
    {
      id: "q",
      code: "Q1",
      name: "Question",
      station_type: "QUESTION",
      maximum_score: 5,
    },
  ];
  let result = assembleResults(exam, roster, stations, [], [], []);
  assert.equal(result.candidates[0].questionTotal.earned, null);
  assert.equal(result.summary.missingProcedureSubmissions, 1);
  assert.equal(result.summary.missingQuestionScores, 1);
  assert.equal(result.candidates[0].marksComplete, false);
  const submissions = [75, 100].map((percentage, i) => ({
    id: `a${i}`,
    station_id: "p",
    candidate_id: "candidate",
    status: "SUBMITTED",
    examiner_id: `e${i}`,
    examiner_name: `Examiner ${i}`,
    station_version: 1,
    calculation: { percentage, criticalFail: i === 0 },
  }));
  const attempts = [
    {
      candidate_id: "candidate",
      phase: "FINISHED",
      candidate_snapshot: {
        fullName: "Frozen candidate",
        examinationNumber: "E1",
      },
    },
  ];
  const answers = [
    {
      candidate_id: "candidate",
      station_id: "q",
      score: 0,
      snapshot_maximum: 5,
      outcome: "COMPLETED",
      finished_at: "now",
    },
  ];
  result = assembleResults(
    exam,
    roster,
    stations,
    submissions,
    attempts,
    answers,
  );
  assert.equal(result.candidates[0].questionTotal.earned, 0);
  assert.equal(result.candidates[0].questionTotal.complete, true);
  assert.deepEqual(
    result.candidates[0].procedures[0].submitted.map((a) => a.percentage),
    [75, 100],
  );
  assert.equal(result.candidates[0].criticalReview, true);
  assert.equal(result.candidates[0].moderationRequired, true);
  assert.equal(result.candidates[0].marksComplete, false);
  assert.equal(result.official, false);
  assert.equal(result.candidates[0].candidate.fullName, "Frozen candidate");
  assert.equal(
    assembleResults(
      exam,
      roster,
      stations,
      submissions,
      [{ ...attempts[0], phase: "CANCELLED" }],
      answers,
    ).candidates[0].marksComplete,
    false,
  );
  assert.equal(
    assembleResults(
      { ...exam, marking_opened_at: null },
      roster,
      stations,
      submissions,
      attempts,
      answers,
    ).candidates[0].marksComplete,
    false,
  );
  assert.equal(
    assembleResults(
      exam,
      roster,
      [{ ...stations[1], maximum_score: null }],
      [],
      [],
      [],
    ).candidates[0].questions[0].state,
    "LEGACY_UNGRADED",
  );
});

test("MCQ scoring validates keys, exact choices and blank answers", () => {
  const key = {
    options: ["A", "B", "C", "D"].map((id) => ({ id, label: `Choice ${id}` })),
    correctOptionId: "B",
    maximumScore: 7,
  };
  assert.equal(calculateMcq(key, "B").score, 7);
  assert.equal(calculateMcq(key, "A").score, 0);
  assert.equal(calculateMcq(key, "").score, 0);
  assert.throws(() => calculateMcq(key, "B extra"));
  assert(!mcqSchema.safeParse({ ...key, correctOptionId: "E" }).success);
  assert(
    !mcqSchema.safeParse({
      ...key,
      options: key.options.map((o) => ({ ...o, label: "Duplicate" })),
    }).success,
  );
});

test("Candidate schemas require verified admission and bounded, versioned, explicit actions", () => {
  assert(
    !admissionInput.safeParse({
      version: 0,
      identityVerified: false,
      deviceApproved: true,
      devicePolicy: "MANAGED_ONLY",
      deviceReference: "PC-01",
      reason: "Verified ID",
    }).success,
  );
  assert(
    !candidateActionInput.safeParse({
      version: 1,
      operationId: randomUUID(),
      action: "SAVE",
      response: "x".repeat(8001),
    }).success,
  );
  assert(
    !candidateActionInput.safeParse({
      version: 1,
      operationId: randomUUID(),
      action: "START",
      deadline: new Date().toISOString(),
    }).success,
  );
  assert(
    !candidateControlInput.safeParse({
      version: 1,
      operationId: randomUUID(),
      action: "EXTEND",
      seconds: -1,
      reason: "Examiner request",
    }).success,
  );
  const review = {
    version: 0,
    operationId: randomUUID(),
    proposedScore: 3,
    maximumScore: 10,
    feedback: "Clear answer",
  };
  assert(questionReviewInput.safeParse(review).success);
  for (const change of [
    { proposedScore: 11 },
    { maximumScore: 0 },
    { feedback: "" },
    { proposedScore: 1.5 },
    { version: -1 },
    { official: true },
  ])
    assert(!questionReviewInput.safeParse({ ...review, ...change }).success);
  const previous = process.env.CANDIDATE_SESSION_LIMIT;
  process.env.CANDIDATE_SESSION_LIMIT = "0";
  assert.throws(deliveryLimits, /Invalid candidate/);
  if (previous === undefined) delete process.env.CANDIDATE_SESSION_LIMIT;
  else process.env.CANDIDATE_SESSION_LIMIT = previous;
});
test(
  "PostgreSQL: private candidate admission, session capacity, station timing, receipts, revocation and immutable responses",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.APP_ORIGIN = "http://localhost:3000";
    process.env.NODE_ENV = "test";
    const previousLimit = process.env.CANDIDATE_SESSION_LIMIT;
    process.env.CANDIDATE_SESSION_LIMIT = "1";
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await migrate(pool);
    const suffix = randomBytes(5).toString("hex"),
      password = `Delivery-${randomBytes(14).toString("hex")}`;
    const adminId = randomUUID(),
      examinerId = randomUUID();
    for (const [id, role] of [
      [adminId, "EXAM_ADMIN"],
      [examinerId, "EXAMINER"],
    ])
      await pool.query(
        "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$3,$4,$5)",
        [
          id,
          `delivery-${id}`,
          "Delivery verification",
          await hashPassword(password),
          role,
        ],
      );
    const app = await createApp();
    try {
      const server = app.getHttpServer(),
        origin = "http://localhost:3000";
      const signIn = async (id: string) =>
        (
          await request(server)
            .post("/api/auth/login")
            .set("Origin", origin)
            .send({ username: `delivery-${id}`, password })
            .expect(200)
        ).headers["set-cookie"][0].split(";")[0];
      const staff = await signIn(adminId),
        examiner = await signIn(examinerId);
      const post = (path: string, body: object, cookie = staff) =>
        request(server)
          .post(`/api/${path}`)
          .set("Origin", origin)
          .set("Cookie", cookie)
          .send(body);
      const get = (path: string, cookie = staff) =>
        request(server).get(`/api/${path}`).set("Cookie", cookie);
      const exam = (
        await post("examinations", {
          title: `Candidate delivery ${suffix}`,
          programmeCode: "NURSING",
          academicSession: "2026/2027",
          markingMode: "SINGLE",
        }).expect(201)
      ).body;
      const candidates: any[] = [];
      for (let i = 0; i < 4; i++) {
        const candidate = (
          await post("candidates", {
            fullName: `Delivery candidate ${i}`,
            matricNumber: `DL/${suffix}/${i}`,
            programmeCode: "NURSING",
            level: "300",
            academicSession: "2026/2027",
          }).expect(201)
        ).body;
        await post(`examinations/${exam.id}/candidates`, {
          candidateId: candidate.id,
          examinationNumber: `DL-${suffix}-${i}`,
        }).expect(201);
        candidates.push(candidate);
      }
      await post(`examinations/${exam.id}/examiners`, { examinerId }).expect(
        201,
      );
      const station = (
        await post(`examinations/${exam.id}/stations`, {
          code: "DL-01",
          name: "Candidate clinical task",
          stationType: "QUESTION",
          position: 1,
          durationSeconds: 120,
          candidateInstructions: "Describe safe hand hygiene.",
          examinerInstructions:
            "PRIVATE examiner instructions must never reach candidates.",
          competencies: "Patient safety",
          weight: 0,
          criteria: [],
        }).expect(201)
      ).body;
      await post(`stations/${station.id}/examiners`, { examinerId }).expect(
        409,
      );
      await post(`stations/${station.id}/score-preview`, {
        version: 1,
        scores: [{ criterionId: randomUUID(), score: 0 }],
      }).expect(409);
      await post(`examinations/${exam.id}/stations`, {
        code: "DL-REST",
        name: "Rest station",
        stationType: "REST",
        position: 2,
        durationSeconds: 30,
        candidateInstructions: "Wait for the rest timer.",
        examinerInstructions: "",
        competencies: "",
        weight: 0,
        criteria: [],
      }).expect(201);
      await post(`examinations/${exam.id}/stations`, {
        code: "DL-PROCEDURE",
        name: "Observed procedure",
        stationType: "ASSESSED",
        position: 3,
        durationSeconds: 120,
        candidateInstructions: "Demonstrate hand hygiene.",
        examinerInstructions: "Grade the demonstration.",
        competencies: "Safety",
        weight: 1,
        criteria: [
          {
            label: "Wash hands",
            kind: "BINARY",
            maxScore: 1,
            weight: 1,
            criticalFail: false,
            criticalThreshold: 0,
          },
        ],
      })
        .expect(201)
        .then(async (result) => {
          await post(`stations/${result.body.id}/examiners`, {
            examinerId,
          }).expect(201);
        });
      const admission = (version = 0) => ({
        version,
        identityVerified: true,
        deviceApproved: true,
        devicePolicy: "MANAGED_ONLY",
        deviceReference: "Verified lab PC-01",
        reason: "Photo ID and approved device checked",
      });
      const path = (candidate = candidates[0]) =>
        `examinations/${exam.id}/candidates/${candidate.id}/admission`;
      await post(path(), admission()).expect(409);
      await post(`examinations/${exam.id}/marking/control`, {
        action: "OPEN",
        version: 1,
        operationId: randomUUID(),
        reason: "Freeze verified delivery setup",
      }).expect(200);
      await post(path(), { ...admission(), identityVerified: false }).expect(
        400,
      );
      await post(path(), admission(), examiner).expect(403);
      await post(path(), {
        ...admission(),
        devicePolicy: "INVIGILATOR_APPROVED",
      }).expect(409);
      const codes: string[] = [];
      for (const candidate of candidates)
        codes.push(
          (await post(path(candidate), admission()).expect(200)).body
            .accessCode,
        );
      await post(path(), admission()).expect(409);
      const stored = (
        await pool.query(
          "SELECT * FROM candidate_admissions WHERE examination_id=$1",
          [exam.id],
        )
      ).rows;
      assert(!JSON.stringify(stored).includes(codes[0]));
      assert(
        !JSON.stringify(
          (
            await pool.query(
              "SELECT details FROM audit_events WHERE entity_id=$1",
              [candidates[0].id],
            )
          ).rows,
        ).includes(codes[0]),
      );
      await get("candidate/attempt", staff).expect(401);
      await get(`examinations/${exam.id}/delivery`, examiner).expect(403);
      const credentials = (index: number, code = codes[index]) => ({
        examinationId: exam.id,
        examinationNumber: `dl-${suffix}-${index}`,
        accessCode: code,
      });
      await request(server)
        .post("/api/candidate/login")
        .send(credentials(0))
        .expect(403);
      const candidateSignIn = async (index: number, code = codes[index]) => {
        const response = await post(
          "candidate/login",
          credentials(index, code),
        ).expect(200);
        assert(response.headers["set-cookie"][0].includes("HttpOnly"));
        assert(response.headers["set-cookie"][0].includes("SameSite=Strict"));
        assert(
          response.headers["set-cookie"][0].includes("Path=/api/candidate"),
        );
        return response.headers["set-cookie"][0].split(";")[0];
      };
      let cookie = await candidateSignIn(0);
      await post("candidate/login", credentials(1)).expect(409);
      const previous = cookie;
      cookie = await candidateSignIn(0);
      await get("candidate/attempt", previous).expect(401);
      await get("examinations", cookie).expect(401);
      const ready = (await get("candidate/attempt", cookie).expect(200)).body;
      assert.equal(ready.phase, "READY");
      assert.equal(ready.progress.total, 3);
      assert(!JSON.stringify(ready).includes("Describe safe hand hygiene"));
      assert(!JSON.stringify(ready).includes("PRIVATE"));
      const candidateAction = (body: object) =>
        post("candidate/attempt/action", body, cookie);
      const operation = (action: string, version: number, extra = {}) => ({
        action,
        version,
        operationId: randomUUID(),
        ...extra,
      });
      await candidateAction(
        operation("START", ready.version, { deadline: "2099-01-01" }),
      ).expect(400);
      const start = operation("START", ready.version);
      await Promise.all([
        candidateAction(start).expect(200),
        candidateAction(start).expect(200),
      ]);
      let view = (await get("candidate/attempt", cookie).expect(200)).body;
      const reviewPath = `examinations/${exam.id}/attempts/${view.attemptId}/stations/1/question-review`;
      const reviewInput = {
        version: 0,
        operationId: randomUUID(),
        proposedScore: 7,
        maximumScore: 10,
        feedback: "Appropriate safety explanation",
      };
      assert.equal(
        (await get(`examinations/${exam.id}/question-responses`).expect(200))
          .body.length,
        0,
      );
      await post(reviewPath, reviewInput).expect(400);
      assert.equal(view.version, 2);
      assert.equal(view.phase, "RUNNING");
      assert(view.remainingMs > 110000 && view.remainingMs <= 120000);
      assert.equal(
        view.currentStation.candidateInstructions,
        "Describe safe hand hygiene.",
      );
      assert(!JSON.stringify(view).includes("PRIVATE"));
      assert(!JSON.stringify(view).includes("Wait for the rest timer"));
      const save = operation("SAVE", view.version, {
        response: "Hand hygiene response",
      });
      await candidateAction(save).expect(200);
      await candidateAction(save).expect(200);
      await candidateAction({ ...save, response: "Receipt misuse" }).expect(
        409,
      );
      view = (await get("candidate/attempt", cookie).expect(200)).body;
      assert.equal(view.version, 3);
      assert.equal(view.response, "Hand hygiene response");
      const controlPath = `examinations/${exam.id}/attempts/${view.attemptId}/control`;
      const control = (action: string, version: number, extra = {}) =>
        operation(action, version, {
          reason: "Invigilator verified timing request",
          ...extra,
        });
      await post(controlPath, control("PAUSE", view.version), examiner).expect(
        403,
      );
      await post(controlPath, control("PAUSE", view.version)).expect(200);
      view = (await get("candidate/attempt", cookie).expect(200)).body;
      const pausedMs = view.remainingMs;
      assert.equal(view.phase, "PAUSED");
      await candidateAction(
        operation("SAVE", view.version, {
          response: "Must not change while paused",
        }),
      ).expect(409);
      assert.equal(
        (await get("candidate/attempt", cookie).expect(200)).body.remainingMs,
        pausedMs,
      );
      const extend = control("EXTEND", view.version, { seconds: 60 });
      await post(controlPath, extend).expect(200);
      await post(controlPath, extend).expect(200);
      view = (await get("candidate/attempt", cookie).expect(200)).body;
      assert.equal(view.remainingMs, pausedMs + 60000);
      const timerAudit = (
        await pool.query(
          "SELECT details FROM audit_events WHERE action='CANDIDATE_CONTROL_EXTEND' AND entity_id=$1",
          [view.attemptId],
        )
      ).rows[0].details;
      assert.equal(timerAudit.before.phase, "PAUSED");
      assert.equal(timerAudit.after.phase, "PAUSED");
      assert.equal(
        timerAudit.after.remainingMs - timerAudit.before.remainingMs,
        60000,
      );
      assert(timerAudit.appliedAt);

      await post(controlPath, control("RESUME", view.version)).expect(200);
      view = (await get("candidate/attempt", cookie).expect(200)).body;
      assert.equal(view.phase, "RUNNING");
      await candidateAction(
        operation("SAVE", view.version - 1, { response: "Stale response" }),
      ).expect(409);
      const rollback = operation("SAVE", view.version, {
        response: "Audited atomic response",
      });
      await pool.query(
        "CREATE FUNCTION test_delivery_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='CANDIDATE_SAVE' THEN RAISE EXCEPTION 'delivery audit test failure'; END IF; RETURN NEW; END $$",
      );
      await pool.query(
        "CREATE TRIGGER test_delivery_audit_failure BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION test_delivery_audit_failure()",
      );
      try {
        await candidateAction(rollback).expect(500);
        assert.equal(
          (
            await pool.query(
              "SELECT response FROM candidate_station_attempts WHERE attempt_id=$1 AND position=1",
              [view.attemptId],
            )
          ).rows[0].response,
          "Hand hygiene response",
        );
        assert.equal(
          (
            await pool.query(
              "SELECT count(*)::int n FROM candidate_operations WHERE operation_id=$1",
              [rollback.operationId],
            )
          ).rows[0].n,
          0,
        );
      } finally {
        await pool.query(
          "DROP TRIGGER test_delivery_audit_failure ON audit_events",
        );
        await pool.query("DROP FUNCTION test_delivery_audit_failure()");
      }
      await candidateAction(rollback).expect(200);
      view = (await get("candidate/attempt", cookie).expect(200)).body;
      await post(`${path()}/revoke`, {
        version: 1,
        reason: "Access revocation verification",
      }).expect(200);
      await get("candidate/attempt", cookie).expect(401);
      const newCode = (await post(path(), admission(2)).expect(200)).body
        .accessCode;
      assert.notEqual(newCode, codes[0]);
      await post("candidate/login", credentials(0, codes[0])).expect(401);
      cookie = await candidateSignIn(0, newCode);
      const reloaded = (await get("candidate/attempt", cookie).expect(200))
        .body;
      assert.equal(reloaded.attemptId, view.attemptId);
      assert.equal(reloaded.response, "Audited atomic response");
      await candidateAction(
        operation("FINISH", reloaded.version, {
          response: "Final clinical response",
        }),
      ).expect(200);
      view = (await get("candidate/attempt", cookie).expect(200)).body;
      assert.equal(view.phase, "READY");
      assert.equal(view.currentStation.stationType, "REST");
      await assert.rejects(
        pool.query(
          "UPDATE candidate_station_attempts SET response='Changed after finish' WHERE attempt_id=$1 AND position=1",
          [view.attemptId],
        ),
        /immutable/,
      );
      await candidateAction(operation("START", view.version)).expect(200);
      view = (await get("candidate/attempt", cookie).expect(200)).body;
      await candidateAction(
        operation("FINISH", view.version, { response: "" }),
      ).expect(400);
      // Advance only the database deadline to simulate elapsed server time.
      const expiredDeadline = (
        await pool.query(
          "UPDATE candidate_attempts SET deadline=clock_timestamp()-interval '1 second',version=version+1 WHERE id=$1 RETURNING deadline",
          [view.attemptId],
        )
      ).rows[0].deadline;
      await candidateAction(
        operation("SAVE", view.version, {
          response: "Late response must not be accepted",
        }),
      ).expect(409);
      view = (await get("candidate/attempt", cookie).expect(200)).body;
      assert.equal(view.phase, "READY");
      assert.equal(view.currentStation.responseMode, "NONE");
      await candidateAction(operation("START", view.version)).expect(200);
      view = (await get("candidate/attempt", cookie).expect(200)).body;
      await candidateAction(
        operation("SAVE", view.version, {
          response: "Examiner should grade this",
        }),
      ).expect(400);
      await candidateAction(
        operation("FINISH", view.version, { response: "Injected answer" }),
      ).expect(400);
      await candidateAction(
        operation("FINISH", view.version, { response: "" }),
      ).expect(200);
      view = (await get("candidate/attempt", cookie).expect(200)).body;
      assert.equal(view.phase, "FINISHED");
      assert.equal(
        new Date(
          (
            await pool.query(
              "SELECT finished_at FROM candidate_station_attempts WHERE attempt_id=$1 AND position=2",
              [view.attemptId],
            )
          ).rows[0].finished_at,
        ).getTime(),
        new Date(expiredDeadline).getTime(),
      );

      assert.equal(view.progress.completed, 3);
      const answersPath = `examinations/${exam.id}/question-responses`;
      await get(answersPath, examiner).expect(403);
      await get(answersPath, cookie).expect(401);
      const answers = (await get(answersPath).expect(200)).body;
      assert.equal(answers.length, 1);
      assert.equal(answers[0].response, "Final clinical response");
      assert.equal(answers[0].reviews.length, 0);
      await post(reviewPath, reviewInput, examiner).expect(403);
      await post(reviewPath, { ...reviewInput, proposedScore: 11 }).expect(400);
      const firstReview = (await post(reviewPath, reviewInput).expect(200))
        .body;
      assert.equal(firstReview.version, 1);
      assert.deepEqual(
        (await post(reviewPath, reviewInput).expect(200)).body,
        firstReview,
      );
      await post(reviewPath, {
        ...reviewInput,
        feedback: "Changed receipt content",
      }).expect(409);
      await post(reviewPath, {
        ...reviewInput,
        operationId: randomUUID(),
      }).expect(409);
      await post(
        `examinations/${exam.id}/attempts/${view.attemptId}/stations/3/question-review`,
        reviewInput,
      ).expect(400);
      const concurrentReviews = await Promise.all(
        [1, 2].map((n) =>
          post(reviewPath, {
            ...reviewInput,
            version: 1,
            operationId: randomUUID(),
            feedback: `Reviewed by colleague ${n}`,
          }),
        ),
      );
      assert.deepEqual(
        concurrentReviews.map((r) => r.status).sort(),
        [200, 409],
      );
      const reviewed = (await get(answersPath).expect(200)).body[0];
      assert.equal(reviewed.reviews.length, 2);
      assert.equal(reviewed.reviews[0].version, 2);
      assert(!JSON.stringify(reviewed).includes("request_hash"));
      assert.equal(reviewed.response, "Final clinical response");
      await assert.rejects(
        pool.query("UPDATE question_reviews SET proposed_score=0 WHERE id=$1", [
          firstReview.id,
        ]),
        /append-only/,
      );
      await assert.rejects(
        pool.query("DELETE FROM question_reviews WHERE id=$1", [
          firstReview.id,
        ]),
        /append-only/,
      );
      await pool.query(
        `CREATE FUNCTION test_question_review_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='QUESTION_REVIEW_SAVED' THEN RAISE EXCEPTION 'question review audit test failure'; END IF; RETURN NEW; END $$`,
      );
      await pool.query(
        "CREATE TRIGGER test_question_review_failure BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION test_question_review_audit_failure()",
      );
      try {
        await post(reviewPath, {
          ...reviewInput,
          version: 2,
          operationId: randomUUID(),
        }).expect(500);
        assert.equal(
          (await get(answersPath).expect(200)).body[0].reviews.length,
          2,
        );
      } finally {
        await pool.query(
          "DROP TRIGGER test_question_review_failure ON audit_events",
        );
        await pool.query("DROP FUNCTION test_question_review_audit_failure()");
      }

      assert.equal(
        (
          await pool.query(
            "SELECT outcome,response FROM candidate_station_attempts WHERE attempt_id=$1 AND position=2",
            [view.attemptId],
          )
        ).rows[0].outcome,
        "TIMEOUT",
      );
      await assert.rejects(
        pool.query(
          "UPDATE candidate_attempts SET version=version+1 WHERE id=$1",
          [view.attemptId],
        ),
        /immutable/,
      );
      await post(path(), admission(3)).expect(409);
      await post("candidate/logout", {}, cookie).expect(200);
      const competingLogins = await Promise.all([
        post("candidate/login", credentials(1)),
        post("candidate/login", credentials(2)),
      ]);
      assert.deepEqual(competingLogins.map((r) => r.status).sort(), [200, 409]);
      const winningCookie = competingLogins
        .find((r) => r.status === 200)!
        .headers["set-cookie"][0].split(";")[0];
      await post("candidate/logout", {}, winningCookie).expect(200);
      const secondCookie = await candidateSignIn(1);
      const second = (await get("candidate/attempt", secondCookie).expect(200))
        .body;
      const close = await post(`examinations/${exam.id}/marking/control`, {
        action: "CLOSE",
        version: 2,
        operationId: randomUUID(),
        reason: "Verify unfinished candidate blocker",
      }).expect(409);
      assert.match(close.body.message, /candidate attempt/);
      const cancel = control("CANCEL", second.version);
      const cancelPath = `examinations/${exam.id}/attempts/${second.attemptId}/control`;
      await post(cancelPath, cancel).expect(200);
      await post(cancelPath, cancel).expect(200);
      await get("candidate/attempt", secondCookie).expect(401);
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int n FROM audit_events WHERE action='CANDIDATE_CONTROL_CANCEL' AND entity_id=$1",
            [second.attemptId],
          )
        ).rows[0].n,
        1,
      );
      for (let i = 0; i < 5; i++)
        await post(
          "candidate/login",
          credentials(2, "incorrect-access-code"),
        ).expect(401);
      await post("candidate/login", credentials(2)).expect(401);
      const recoveredCode = (
        await post(path(candidates[2]), admission(1)).expect(200)
      ).body.accessCode;
      const thirdCookie = await candidateSignIn(2, recoveredCode);
      await pool.query(
        "UPDATE candidate_admissions SET expires_at=clock_timestamp()-interval '1 second' WHERE examination_id=$1 AND candidate_id=$2",
        [exam.id, candidates[2].id],
      );
      await get("candidate/attempt", thirdCookie).expect(401);
      // A question-only examination requires candidates and prompts, but no checklist examiners.
      const questionExam = (
        await post("examinations", {
          title: `Questions only ${suffix}`,
          programmeCode: "NURSING",
          academicSession: "2026/2027",
          markingMode: "DUAL",
        }).expect(201)
      ).body;
      await post(`examinations/${questionExam.id}/candidates`, {
        candidateId: candidates[0].id,
        examinationNumber: `Q-${suffix}`,
      }).expect(201);
      for (let index = 1; index < 4; index++)
        await post(`examinations/${questionExam.id}/candidates`, {
          candidateId: candidates[index].id,
          examinationNumber: `Q-${suffix}-${index}`,
        }).expect(201);
      await post(`examinations/${questionExam.id}/stations`, {
        code: "Q-ONLY",
        name: "Clinical question",
        stationType: "QUESTION",
        position: 1,
        durationSeconds: 60,
        candidateInstructions: "Describe safe patient identification.",
        examinerInstructions: "",
        competencies: "Safety",
        weight: 0,
        criteria: [],
        mcq: {
          options: ["A", "B", "C", "D"].map((id) => ({
            id,
            label: `Safe choice ${id}`,
          })),
          correctOptionId: "B",
          maximumScore: 5,
        },
      }).expect(201);
      assert.equal(
        (
          await get(`examinations/${questionExam.id}/station-readiness`).expect(
            200,
          )
        ).body.configurationComplete,
        true,
      );
      await post(`examinations/${questionExam.id}/marking/control`, {
        action: "OPEN",
        version: 1,
        operationId: randomUUID(),
        reason: "Verify question-only configuration",
      }).expect(200);
      const resultPath = `examinations/${questionExam.id}/results-overview`;
      await get(resultPath, examiner).expect(403);
      await get(resultPath, cookie).expect(401);
      await get(`examinations/${randomUUID()}/results-overview`).expect(404);
      const beforeResults = (await get(resultPath).expect(200)).body;
      assert.equal(beforeResults.summary.missingQuestionScores, 4);
      assert.equal(beforeResults.candidates[0].questionTotal.earned, null);
      for (const [index, choice] of ["B", "A", "", "B"].entries()) {
        const number = index === 0 ? `Q-${suffix}` : `Q-${suffix}-${index}`;
        const code = (
          await post(
            `examinations/${questionExam.id}/candidates/${candidates[index].id}/admission`,
            admission(),
          ).expect(200)
        ).body.accessCode;
        const auth = await post("candidate/login", {
          examinationId: questionExam.id,
          examinationNumber: number,
          accessCode: code,
        }).expect(200);
        const mcqCookie = auth.headers["set-cookie"][0].split(";")[0];
        let state = (await get("candidate/attempt", mcqCookie).expect(200))
          .body;
        assert(!JSON.stringify(state).includes("correctOptionId"));
        assert(!JSON.stringify(state).includes("Safe choice"));
        await post(
          "candidate/attempt/action",
          operation("START", state.version),
          mcqCookie,
        ).expect(200);
        state = (await get("candidate/attempt", mcqCookie).expect(200)).body;
        assert.equal(state.currentStation.mcq.options.length, 4);
        assert(!JSON.stringify(state).includes("correctOptionId"));
        await post(
          "candidate/attempt/action",
          operation("SAVE", state.version, { response: "Invalid option" }),
          mcqCookie,
        ).expect(400);
        if (index === 3) {
          await post(
            "candidate/attempt/action",
            operation("SAVE", state.version, { response: choice }),
            mcqCookie,
          ).expect(200);
          await pool.query(
            "UPDATE candidate_attempts SET deadline=clock_timestamp()-interval '1 second',version=version+1 WHERE id=$1",
            [state.attemptId],
          );
          await get("candidate/attempt", mcqCookie).expect(200);
        } else {
          const finish = operation("FINISH", state.version, {
            response: choice,
          });
          await post("candidate/attempt/action", finish, mcqCookie).expect(200);
          await post("candidate/attempt/action", finish, mcqCookie).expect(200);
        }
        const results = (
          await get(
            `examinations/${questionExam.id}/question-responses`,
          ).expect(200)
        ).body;
        const own = results.find((r: any) => r.attempt_id === state.attemptId);
        assert.equal(
          own.automatic_score.score,
          index === 0 || index === 3 ? 5 : 0,
        );
        assert.equal(own.automatic_score.maximum_score, 5);
        assert.equal(own.outcome, index === 3 ? "TIMEOUT" : "COMPLETED");
        await assert.rejects(
          pool.query(
            "UPDATE question_auto_scores SET score=0 WHERE attempt_id=$1",
            [state.attemptId],
          ),
          /append-only/,
        );
        assert.equal(
          (
            await pool.query(
              "SELECT count(*)::int AS n FROM question_auto_scores WHERE attempt_id=$1",
              [state.attemptId],
            )
          ).rows[0].n,
          1,
        );
        await post(
          `examinations/${questionExam.id}/attempts/${state.attemptId}/stations/1/question-review`,
          reviewInput,
        ).expect(400);
        await post("candidate/logout", {}, mcqCookie).expect(200);
      }
      const overview = (await get(resultPath).expect(200)).body;
      assert.equal(overview.summary.candidates, 4);
      assert.equal(overview.summary.marksComplete, 4);
      assert.equal(overview.summary.missingQuestionScores, 0);
      assert.deepEqual(
        overview.candidates.map((c: any) => c.questionTotal.earned).sort(),
        [0, 0, 5, 5],
      );
      assert(
        overview.candidates.every(
          (c: any) => c.questionTotal.expectedMaximum === 5,
        ),
      );
      assert(!JSON.stringify(overview).includes("correctOptionId"));
      assert(!JSON.stringify(overview).includes("Safe choice"));
      assert.equal(overview.official, false);
      assert.equal(overview.statistics.submitted, 4);
      assert.equal(overview.statistics.passed, 2);
      assert.equal(overview.statistics.failed, 2);
      assert.equal(overview.statistics.passPercentage, 50);
      assert.equal(overview.statistics.failPercentage, 50);
      const sheetPath = `examinations/${questionExam.id}/result-sheet-pdf`,
        settingsPath = `examinations/${questionExam.id}/result-sheet-settings`;
      await post(sheetPath, {}).expect(409);
      const sheetSettings = {
        version: 0,
        institutionName: "Demonstration College of Nursing and Midwifery",
        address: "Demonstration address",
        headerText: "Nursing examination",
        primaryColor: "#103d48",
        logoData: null,
        passMark: 50,
      };
      const patchSettings = (body: object, cookieValue = staff) =>
        request(server)
          .patch(`/api/${settingsPath}`)
          .set("Origin", origin)
          .set("Cookie", cookieValue)
          .send(body);
      await patchSettings(sheetSettings, examiner).expect(403);
      await patchSettings({ ...sheetSettings, version: 99 }).expect(409);
      await patchSettings(sheetSettings).expect(200);
      await patchSettings(sheetSettings).expect(409);
      const pdf = await post(sheetPath, {})
        .buffer(true)
        .parse((response: any, callback: any) => {
          const chunks: Buffer[] = [];
          response.on("data", (chunk: Buffer) => chunks.push(chunk));
          response.on("end", () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200);
      assert.equal(pdf.body.subarray(0, 5).toString(), "%PDF-");
      assert.match(pdf.headers["content-type"], /application\/pdf/);
      assert.equal(
        createHash("sha256").update(pdf.body).digest("hex"),
        pdf.headers["x-caosce-report-sha256"],
      );
      await assert.rejects(
        pool.query(
          "UPDATE result_sheet_revisions SET document='{}' WHERE examination_id=$1",
          [questionExam.id],
        ),
        /append-only/,
      );
      const reportPath = `examinations/${questionExam.id}/results-report`;
      await post(reportPath, { format: "SUMMARY" }, examiner).expect(403);
      await post(reportPath, { format: "SUMMARY" }, cookie).expect(401);
      await post(reportPath, { format: "PDF" }).expect(400);
      await post(`examinations/${randomUUID()}/results-report`, {
        format: "SUMMARY",
      }).expect(404);
      const report = await post(reportPath, { format: "SUMMARY" }).expect(200);
      assert.match(report.headers["content-type"], /text\/csv/);
      assert.match(
        report.headers["content-disposition"],
        /attachment; filename="caosce-working-summary-/,
      );
      const reportHash = createHash("sha256")
        .update(report.text, "utf8")
        .digest("hex");
      assert.equal(report.headers["x-caosce-report-sha256"], reportHash);
      const exported = parseReport(report.text);
      assert.equal(exported.length, 6);
      assert(exported.every((row) => row.length === exported[0].length));
      assert.equal(
        exported[2][exported[0].indexOf("Question marks earned")],
        "5",
      );
      const recorded = (
        await pool.query(
          "SELECT details FROM audit_events WHERE entity_id=$1 AND action='RESULTS_REPORT_GENERATED'",
          [report.headers["x-caosce-report-id"]],
        )
      ).rows[0];
      assert.equal(recorded.details.sha256, reportHash);
      assert.equal(recorded.details.candidates, 4);
      assert.equal(recorded.details.official, false);
      const details = await post(reportPath, { format: "STATIONS" }).expect(
        200,
      );
      assert(!details.text.includes("correctOptionId"));
      assert(!details.text.includes("Safe choice"));
      const detailedRows = parseReport(details.text);
      assert(
        detailedRows.every((row) => row.length === detailedRows[0].length),
      );
      await pool.query(
        `CREATE FUNCTION test_report_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='RESULTS_REPORT_GENERATED' THEN RAISE EXCEPTION 'report audit test failure'; END IF; RETURN NEW; END $$`,
      );
      await pool.query(
        "CREATE TRIGGER test_report_failure BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION test_report_audit_failure()",
      );
      try {
        const denied = await post(reportPath, { format: "SUMMARY" }).expect(
          500,
        );
        assert(!String(denied.headers["content-type"]).includes("text/csv"));
        const deniedPdf = await post(sheetPath, {}).expect(500);
        assert(
          !String(deniedPdf.headers["content-type"]).includes(
            "application/pdf",
          ),
        );
      } finally {
        await pool.query("DROP TRIGGER test_report_failure ON audit_events");
        await pool.query("DROP FUNCTION test_report_audit_failure()");
      }
    } finally {
      await app.close();
      await pool.end();
      if (previousLimit === undefined)
        delete process.env.CANDIDATE_SESSION_LIMIT;
      else process.env.CANDIDATE_SESSION_LIMIT = previousLimit;
    }
  },
);
