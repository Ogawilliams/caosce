import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hashPassword,
  verifyPassword,
  tokenHash,
  permissions,
} from "../apps/api/src/security";
import { createExamination } from "../apps/api/src/examinations";
test("password hashes are salted and incorrect passwords fail", async () => {
  const a = await hashPassword("long-test-password");
  const b = await hashPassword("long-test-password");
  assert.notEqual(a, b);
  assert(await verifyPassword("long-test-password", a));
  assert.equal(await verifyPassword("wrong", a), false);
  assert.equal(await verifyPassword("wrong", "malformed"), false);
});
test("deny by default for examiners and candidates", () => {
  assert(!permissions.EXAMINER.includes("exam:create"));
  assert(!permissions.CANDIDATE.includes("exam:read"));
  assert(permissions.SUPER_ADMIN.includes("audit:read"));
  assert(!permissions.EXAM_ADMIN.includes("audit:read"));
  assert.equal(tokenHash("a").length, 64);
});
test("exam configuration rejects invalid sessions, unknown fields and unsafe capacity", () => {
  const base = {
    title: "Nursing finals",
    programmeCode: "NURSING",
    academicSession: "2026/2027",
    markingMode: "DUAL",
  };
  assert(createExamination.safeParse(base).success);
  for (const change of [
    { academicSession: "2026/2028" },
    { candidateCapacity: 0 },
    { candidateCapacity: 1.5 },
    { status: "ACTIVE" },
    { programmeCode: "OTHER" },
    { markingMode: "TRIPLE" },
  ])
    assert(!createExamination.safeParse({ ...base, ...change }).success);
  const value = createExamination.parse(base);
  assert.equal(value.devicePolicy, "MANAGED_ONLY");
  assert.equal(value.candidateCapacity, 100);
  assert.equal(value.navigationPolicy, "SEQUENTIAL");
});
