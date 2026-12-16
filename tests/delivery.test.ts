import { csvCell, resultReport } from "../apps/api/src/result-reports";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID, randomBytes } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import { migrate } from "../scripts/migrate";
import { hashPassword } from "../apps/api/src/security";
import { assembleResults } from "../apps/api/src/results";
import { calculateMcq, mcqSchema } from "../apps/api/src/mcq";
import { questionReviewInput } from "../apps/api/src/question-reviews";
import { createApp } from "../apps/api/src/bootstrap";
import {
  admissionInput,
  candidateActionInput,
  candidateControlInput,
  deliveryLimits,
} from "../apps/api/src/delivery.schemas";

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
// Fixed six-station delivery integration and browser coverage: circuit.test.ts.
