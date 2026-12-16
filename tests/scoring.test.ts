import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { previewScore, stationMark } from "../apps/api/src/scoring";
import { stationSchema } from "../apps/api/src/stations.schemas";
test("Checklist preview calculates weighted fractions exactly and flags configured critical failures", () => {
  const a = {
      id: randomUUID(),
      maxScore: 1,
      weight: 1,
      criticalFail: true,
      criticalThreshold: 0,
    },
    b = {
      id: randomUUID(),
      maxScore: 4,
      weight: 3,
      criticalFail: false,
      criticalThreshold: 0,
    };
  const values = [
    { criterionId: a.id, score: 0 },
    { criterionId: b.id, score: 4 },
  ];
  const result = previewScore([a, b], values);
  assert.equal(result.percentage, 75);
  assert.equal(result.criticalFail, true);
  assert.deepEqual(result.failedCriticalCriteria, [a.id]);
  assert.equal(result.official, false);
  assert.equal(previewScore([b, a], values).percentageBasisPoints, 7500);
  assert.equal(
    previewScore(
      [
        { ...a, weight: 10 },
        { ...b, weight: 30 },
      ],
      values,
    ).percentageBasisPoints,
    7500,
  );
  for (const [max, score, expected] of [
    [3, 1, 3333],
    [32, 1, 313],
    [3, 3, 10000],
    [10, 0, 0],
  ]) {
    const c = { ...b, maxScore: max, weight: 1 };
    assert.equal(
      previewScore([c], [{ criterionId: c.id, score }]).percentageBasisPoints,
      expected,
    );
  }
  assert.equal(
    previewScore(
      [{ ...b, criticalFail: true, criticalThreshold: 2 }],
      [{ criterionId: b.id, score: 2 }],
    ).criticalFail,
    true,
  );
});
test("Checklist preview rejects missing, duplicate, unknown, fractional and out-of-range scores", () => {
  const c = {
    id: randomUUID(),
    maxScore: 4,
    weight: 1,
    criticalFail: false,
    criticalThreshold: 0,
  };
  for (const scores of [
    [],
    [{ criterionId: randomUUID(), score: 1 }],
    [{ criterionId: c.id, score: 5 }],
    [{ criterionId: c.id, score: -1 }],
    [{ criterionId: c.id, score: 0.5 }],
    [
      { criterionId: c.id, score: 1 },
      { criterionId: c.id, score: 2 },
    ],
  ])
    assert.throws(() => previewScore([c], scores));
  assert.throws(() =>
    previewScore([{ ...c, maxScore: 0 }], [{ criterionId: c.id, score: 0 }]),
  );
});
test("Station validation distinguishes rest stations, binary scoring and critical thresholds", () => {
  const base = {
    code: "nur-01",
    name: "Patient assessment",
    stationType: "ASSESSED",
    position: 1,
    durationSeconds: 300,
    candidateInstructions: "Assess the patient",
    examinerInstructions: "Observe safely",
    competencies: "Assessment",
    weight: 1,
    criteria: [
      {
        label: "Hand hygiene",
        kind: "BINARY",
        maxScore: 1,
        weight: 1,
        criticalFail: true,
        criticalThreshold: 0,
      },
    ],
  };
  assert.equal(stationSchema.parse(base).code, "NUR-01");
  assert(
    stationSchema.safeParse({ ...base, criteria: [] }).success,
    "Unconfigured draft Procedure station is allowed",
  );
  const question = {
    ...base,
    stationType: "QUESTION",
    weight: 0,
    criteria: [],
    examinerInstructions: "",
  };
  assert(stationSchema.safeParse(question).success);
  for (const change of [
    { candidateInstructions: "   " },
    { weight: 1 },
    { criteria: base.criteria },
  ])
    assert(!stationSchema.safeParse({ ...question, ...change }).success);

  assert(
    stationSchema.safeParse({
      ...base,
      stationType: "REST",
      weight: 0,
      criteria: [],
    }).success,
  );
  for (const change of [
    { durationSeconds: 0 },
    { durationSeconds: 1.5 },
    { stationType: "REST" },

    { criteria: [{ ...base.criteria[0], maxScore: 2 }] },
    { criteria: [{ ...base.criteria[0], criticalThreshold: 1 }] },
    { criteria: [{ ...base.criteria[0], weight: 0 }] },
    { status: "ACTIVE" },
  ])
    assert(!stationSchema.safeParse({ ...base, ...change }).success);
});

test("Configured station maximum scales marks without changing weighted percentages", () => {
  assert.deepEqual(stationMark(7500, 20), { score: 15, maximumScore: 20 });
  assert.deepEqual(stationMark(3333, 50), { score: 16.67, maximumScore: 50 });
  assert.deepEqual(stationMark(10000, 1000), {
    score: 1000,
    maximumScore: 1000,
  });
  assert.deepEqual(stationMark(0, 20), { score: 0, maximumScore: 20 });
  for (const max of [0, -1, 1001, 0.5])
    assert.throws(() => stationMark(5000, max));
});
