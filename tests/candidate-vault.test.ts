import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  CandidateVault,
  CandidateDraft,
  candidateDraftMatches,
  candidateVaultId,
  candidateDraftSchema,
} from "../apps/web/app/candidate-vault";
import {
  VaultStore,
  VaultRecord,
  DeviceConflict,
} from "../apps/web/app/device-vault";
class MemoryStore implements VaultStore {
  rows = new Map<string, VaultRecord>();
  fail = false;
  async read(id: string) {
    return structuredClone(this.rows.get(id));
  }
  async replace(
    id: string,
    expected: string | null,
    record: VaultRecord | null,
  ) {
    if (this.fail) throw new Error("Storage quota failure");
    const old = this.rows.get(id);
    if ((old ? `${old.generation}:${old.revision}` : null) !== expected)
      throw new DeviceConflict();
    if (record) this.rows.set(id, structuredClone(record));
    else this.rows.delete(id);
  }
}
function draft(): CandidateDraft {
  return {
    format: "CAOSCE_CANDIDATE_V1",
    origin: "https://exam.school.test",
    attemptId: randomUUID(),
    stationCode: "Q-02",
    deadline: new Date(Date.now() + 600000).toISOString(),
    version: 2,
    response: "PRIVATE_CANDIDATE_ANSWER",
    pending: null,
  };
}
test("Candidate vault: encrypted persistence, code-only unlock, origin/attempt isolation and tamper rejection", async () => {
  const store = new MemoryStore(),
    d = draft(),
    code = "Private-access-code-123456";
  const vault = await CandidateVault.open(d.origin, d.attemptId, code, store);
  await vault.save(d);
  assert.deepEqual(await vault.load(), d);
  const encoded = JSON.stringify([...store.rows.values()]);
  assert(!encoded.includes(d.response));
  assert(!encoded.includes(code));
  assert(!encoded.includes(d.attemptId));
  vault.lock();
  await assert.rejects(vault.load());
  await assert.rejects(
    CandidateVault.open(
      d.origin,
      d.attemptId,
      "Wrong-access-code-123456",
      store,
    ),
  );
  const reopened = await CandidateVault.open(
    d.origin,
    d.attemptId,
    code,
    store,
  );
  assert.deepEqual(await reopened.load(), d);
  await assert.rejects(reopened.save({ ...d, attemptId: randomUUID() }));
  const other = await CandidateVault.open(d.origin, randomUUID(), code, store);
  assert.equal(await other.load(), null);
  const id = await candidateVaultId(d.origin, d.attemptId),
    row = store.rows.get(id)!;
  row.payload!.data =
    (row.payload!.data[0] === "0" ? "1" : "0") + row.payload!.data.slice(1);
  const damaged = await CandidateVault.open(d.origin, d.attemptId, code, store);
  await assert.rejects(damaged.load());
});
test("Candidate vault: durable exact pending receipt, stale-tab conflicts and failed-write preservation", async () => {
  const store = new MemoryStore(),
    d = draft(),
    code = "Private-access-code-654321";
  const first = await CandidateVault.open(d.origin, d.attemptId, code, store),
    second = await CandidateVault.open(d.origin, d.attemptId, code, store);
  const pending = {
    action: "SAVE" as const,
    version: d.version,
    operationId: randomUUID(),
    response: d.response,
  };
  await first.save({ ...d, pending });
  await assert.rejects(
    second.save({ ...d, response: "other" }),
    DeviceConflict,
  );
  const reopened = await CandidateVault.open(
    d.origin,
    d.attemptId,
    code,
    store,
  );
  assert.deepEqual((await reopened.load())?.pending, pending);
  store.fail = true;
  await assert.rejects(first.save({ ...d, response: "quota lost" }));
  store.fail = false;
  assert.deepEqual((await reopened.load())?.pending, pending);
  await first.clear();
  await assert.rejects(second.save(d), DeviceConflict);
  assert.equal(
    await (
      await CandidateVault.open(d.origin, d.attemptId, code, store)
    ).load(),
    null,
  );
  assert(
    !candidateDraftSchema.safeParse({
      ...d,
      pending: { ...pending, response: "mismatch" },
    }).success,
  );
});
test("Candidate recovery gates: cutoff, station, attempt, origin and version remain authoritative", () => {
  const d = draft(),
    current = {
      origin: d.origin,
      attemptId: d.attemptId,
      stationCode: d.stationCode,
      deadline: d.deadline,
      version: d.version,
      phase: "RUNNING",
      remainingMs: 10000,
    };
  assert.equal(candidateDraftMatches(d, current), null);
  for (const change of [
    { origin: "https://other.test" },
    { attemptId: randomUUID() },
    { stationCode: "Q-04" },
    { deadline: new Date(Date.now() + 300000).toISOString() },
    { remainingMs: 0 },
    { phase: "FINISHED" },
    { version: 3 },
  ])
    assert(candidateDraftMatches(d, { ...current, ...change }));
  const pending = {
    action: "SAVE" as const,
    version: d.version,
    operationId: randomUUID(),
    response: d.response,
  };
  assert.equal(
    candidateDraftMatches({ ...d, pending }, { ...current, version: 3 }),
    null,
    "Only the exact pending operation may be replayed after a version change; the API decides whether a receipt exists",
  );
  assert(
    candidateDraftMatches(
      { ...d, pending },
      { ...current, version: 3, remainingMs: 0 },
    ),
  );
});
