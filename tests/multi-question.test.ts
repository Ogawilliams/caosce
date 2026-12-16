import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateMcq, mcqSchema, publicMcq } from "../apps/api/src/mcq";
const id = "2ade98f1-64a6-47b5-b02c-ab7e122c41a9";
const head = {
  options: ["A", "B", "C", "D"].map((id) => ({ id, label: `Choice ${id}` })),
  correctOptionId: "B",
  maximumScore: 5,
};
const key = {
  ...head,
  additionalQuestions: [
    {
      ...head,
      id,
      prompt: "Related clinical question",
      correctOptionId: "A",
      maximumScore: 2,
    },
  ],
};
test("Multi-question marking: combined maximum, partial credit, blanks and legacy compatibility", () => {
  assert.deepEqual(calculateMcq(key, JSON.stringify({ Q1: "B", [id]: "A" })), {
    score: 7,
    maximumScore: 7,
    algorithm: "MCQ_SET_V2",
  });
  assert.equal(calculateMcq(key, JSON.stringify({ [id]: "A" })).score, 2);
  assert.equal(
    calculateMcq(key, JSON.stringify({ Q1: "A", [id]: "B" })).score,
    0,
  );
  assert.equal(calculateMcq(key, "").score, 0);
  assert.deepEqual(calculateMcq(head, "B"), {
    score: 5,
    maximumScore: 5,
    algorithm: "MCQ_EXACT_V1",
  });
  for (const response of [
    "B",
    "[]",
    "null",
    "1",
    '{"unknown":"A"}',
    '{"Q1":"E"}',
    '{"Q1":true}',
    '{"Q1":{}}',
  ])
    assert.throws(() => calculateMcq(key, response));
});
test("Question-set validation and public projection protect all nested keys", () => {
  assert(mcqSchema.safeParse(key).success);
  assert(
    !mcqSchema.safeParse({
      ...key,
      additionalQuestions: [
        ...key.additionalQuestions,
        ...key.additionalQuestions,
      ],
    }).success,
  );
  assert(!mcqSchema.safeParse({ ...key, maximumScore: 1000 }).success);
  assert(
    !mcqSchema.safeParse({
      ...key,
      additionalQuestions: Array.from(
        { length: 50 },
        () => key.additionalQuestions[0],
      ),
    }).success,
  );
  const visible = publicMcq(key);
  assert(!JSON.stringify(visible).includes("correctOptionId"));
  assert.equal(
    visible.additionalQuestions?.[0].prompt,
    key.additionalQuestions[0].prompt,
  );
  assert.equal(key.additionalQuestions[0].correctOptionId, "A");
});
