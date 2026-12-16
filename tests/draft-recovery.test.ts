import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  decryptDraft,
  encryptDraft,
  MAX_RECOVERY_BYTES,
  RecoveryDraft,
  validateRecovery,
} from "../apps/web/app/draft-recovery";

function fixture() {
  const criterion = { id: randomUUID(), maxScore: 4 };
  const draft: RecoveryDraft = {
    format: "CAOSCE_DRAFT_V1",
    origin: "http://localhost:3000",
    examinerId: randomUUID(),
    stationId: randomUUID(),
    candidateId: randomUUID(),
    stationVersion: 3,
    version: 1,
    savedAt: new Date().toISOString(),
    scores: { [criterion.id]: "2" },
    comment: "Private examiner observation",
    pending: null,
  };
  const current = {
    ...draft,
    canEdit: true,
    allowComments: true,
    criteria: [criterion],
  };
  return { draft, current, criterion };
}
test("Encrypted recovery: randomized authenticated encryption, wrong passwords, tampering and bounded formats", async () => {
  const { draft } = fixture();
  const password = "independent-recovery-password";
  const encrypted = await encryptDraft(draft, password);
  assert.notEqual(encrypted, await encryptDraft(draft, password));
  assert(!encrypted.includes(draft.comment));
  assert(!encrypted.includes(draft.examinerId));
  assert(!encrypted.includes(draft.candidateId));
  assert.deepEqual(await decryptDraft(encrypted, password), draft);
  await assert.rejects(
    decryptDraft(encrypted, "wrong-password-value"),
    /Cannot unlock/,
  );
  const envelope = JSON.parse(encrypted);
  envelope.ciphertext =
    (envelope.ciphertext[0] === "0" ? "1" : "0") + envelope.ciphertext.slice(1);
  await assert.rejects(
    decryptDraft(JSON.stringify(envelope), password),
    /Cannot unlock/,
  );
  envelope.format = "CAOSCE_ENCRYPTED_DRAFT_V2";
  await assert.rejects(
    decryptDraft(JSON.stringify(envelope), password),
    /Cannot unlock/,
  );
  await assert.rejects(
    decryptDraft("x".repeat(MAX_RECOVERY_BYTES + 1), password),
    /too large/,
  );
  await assert.rejects(decryptDraft("{}", password), /Cannot unlock/);
  await assert.rejects(encryptDraft(draft, "short"), /12 and 200/);
  await assert.rejects(
    encryptDraft({ ...draft, unexpected: true } as RecoveryDraft, password),
  );
});
test("Recovery binds account/server/candidate/revision, refuses stale or locked drafts and validates scores", () => {
  const { draft, current, criterion } = fixture();
  assert.deepEqual(validateRecovery(draft, current).scores, draft.scores);
  for (const field of [
    "origin",
    "examinerId",
    "stationId",
    "candidateId",
    "stationVersion",
  ] as const) {
    const changed = {
      ...current,
      [field]: field === "stationVersion" ? 4 : randomUUID(),
    };
    assert.throws(() => validateRecovery(draft, changed), /different/);
  }
  assert.throws(
    () => validateRecovery(draft, { ...current, version: 2 }),
    /changed or is locked/,
  );
  assert.throws(
    () => validateRecovery(draft, { ...current, canEdit: false }),
    /changed or is locked/,
  );
  assert.throws(
    () => validateRecovery(draft, { ...current, allowComments: false }),
    /Comments are disabled/,
  );
  assert.throws(
    () =>
      validateRecovery({ ...draft, scores: { [criterion.id]: "5" } }, current),
    /do not match/,
  );
  assert.throws(
    () =>
      validateRecovery({ ...draft, scores: { [randomUUID()]: "1" } }, current),
    /do not match/,
  );
  assert.throws(() =>
    validateRecovery({ ...draft, scores: { [criterion.id]: "-1" } }, current),
  );
  assert.throws(() =>
    validateRecovery({ ...draft, scores: { [criterion.id]: "1.5" } }, current),
  );
});
test("Recovery preserves the exact pending receipt for replay even after a server commit; no fresh operation is generated", async () => {
  const { draft, current, criterion } = fixture();
  draft.pending = {
    submit: true,
    body: {
      version: 1,
      stationVersion: 3,
      operationId: randomUUID(),
      scores: [{ criterionId: criterion.id, score: 4 }],
      comment: "Original submitted comment",
    },
  };
  const recovered = await decryptDraft(
    await encryptDraft(draft, "replay-original-request"),
    "replay-original-request",
  );
  const value = validateRecovery(recovered, {
    ...current,
    version: 2,
    canEdit: false,
  });
  assert.deepEqual(value.pending, draft.pending);
  assert.deepEqual(value.scores, { [criterion.id]: "4" });
  assert.equal(value.comment, "Original submitted comment");
  recovered.pending!.body.version++;
  assert.throws(() => validateRecovery(recovered, current), /inconsistent/);
});
