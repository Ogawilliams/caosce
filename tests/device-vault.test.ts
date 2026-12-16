import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  DeviceConflict,
  DeviceVault,
  VaultRecord,
  VaultStore,
  vaultId,
} from "../apps/web/app/device-vault";
import { RecoveryDraft } from "../apps/web/app/draft-recovery";

class MemoryStore implements VaultStore {
  records = new Map<string, VaultRecord>();
  fail = false;
  async read(id: string) {
    return structuredClone(this.records.get(id));
  }
  async replace(
    id: string,
    expected: string | null,
    record: VaultRecord | null,
  ) {
    if (this.fail) throw new Error("Simulated storage quota failure");
    const current = this.records.get(id);
    if (
      (current ? `${current.generation}:${current.revision}` : null) !==
      expected
    )
      throw new DeviceConflict();
    if (record) this.records.set(id, structuredClone(record));
    else this.records.delete(id);
  }
}
function fixture(): RecoveryDraft {
  return {
    format: "CAOSCE_DRAFT_V1",
    origin: "http://localhost:3000",
    examinerId: randomUUID(),
    stationId: randomUUID(),
    candidateId: randomUUID(),
    stationVersion: 2,
    version: 1,
    scores: { [randomUUID()]: "1" },
    comment: "Sensitive device-only observation",
    savedAt: new Date().toISOString(),
    pending: null,
  };
}
const password = "device-test-unlock-password";
test("Device vault: ciphertext-only persistence, refresh unlock, account isolation, tamper rejection and key locking", async () => {
  const draft = fixture(),
    store = new MemoryStore();
  const vault = await DeviceVault.open(draft, password, true, store);
  await vault.save(draft);
  const id = await vaultId(draft),
    serialized = JSON.stringify([...store.records]);
  for (const secret of [
    draft.comment,
    draft.examinerId,
    draft.stationId,
    draft.candidateId,
    password,
  ])
    assert(!serialized.includes(secret));
  await assert.rejects(
    DeviceVault.open(draft, "wrong-device-password", false, store),
    /Cannot unlock/,
  );
  await assert.rejects(
    DeviceVault.open(
      { ...draft, examinerId: randomUUID() },
      password,
      false,
      store,
    ),
    /no device copy/,
  );
  await assert.rejects(
    vault.save({ ...draft, candidateId: randomUUID() }),
    /another assessment/,
  );
  vault.lock();
  await assert.rejects(vault.save(draft), /locked/);
  await assert.rejects(vault.load(), /locked/);
  const reopened = await DeviceVault.open(draft, password, false, store);
  assert.deepEqual(await reopened.load(), draft);
  await reopened.save(draft);
  const ciphertext1 = store.records.get(id)!.payload!.data;
  await reopened.save(draft);
  assert.notEqual(store.records.get(id)!.payload!.data, ciphertext1);
  reopened.lock();
  const damaged = store.records.get(id)!;
  damaged.payload!.data =
    (damaged.payload!.data[0] === "0" ? "1" : "0") +
    damaged.payload!.data.slice(1);
  const tampered = await DeviceVault.open(draft, password, false, store);
  await assert.rejects(tampered.load());
});
test("Device vault: serialized updates, atomic cross-tab conflicts, safe cleanup and delete/recreate generation protection", async () => {
  const draft = fixture(),
    store = new MemoryStore();
  const first = await DeviceVault.open(draft, password, true, store);
  const second = await DeviceVault.open(draft, password, false, store);
  await Promise.all([
    first.save({ ...draft, comment: "first edit" }),
    first.save({ ...draft, comment: "latest edit" }),
  ]);
  assert.equal((await first.load())!.comment, "latest edit");
  await assert.rejects(second.save(draft), DeviceConflict);
  await assert.rejects(second.clear(), DeviceConflict);
  await assert.rejects(second.forget(), DeviceConflict);
  await first.clear();
  assert.equal(await first.load(), null);
  const refreshed = await DeviceVault.open(draft, password, false, store);
  assert.equal(await refreshed.load(), null);
  await first.forget();
  const replacement = await DeviceVault.open(draft, password, true, store);
  await assert.rejects(refreshed.save(draft), DeviceConflict);
  await replacement.save(draft);
  assert.deepEqual(await replacement.load(), draft);
});
test("Device vault: a failed storage transaction preserves the previous draft and pending request receipts survive reopening", async () => {
  const draft = fixture(),
    store = new MemoryStore();
  const vault = await DeviceVault.open(draft, password, true, store);
  draft.pending = {
    submit: true,
    body: {
      version: 1,
      stationVersion: 2,
      operationId: randomUUID(),
      scores: [],
      comment: draft.comment,
    },
  };
  await vault.save(draft);
  store.fail = true;
  await assert.rejects(
    vault.save({ ...draft, comment: "must not replace" }),
    /quota/,
  );
  await assert.rejects(vault.clear(), /quota/);
  store.fail = false;
  const reopened = await DeviceVault.open(draft, password, false, store);
  assert.deepEqual(await reopened.load(), draft);
  await assert.rejects(
    DeviceVault.open(draft, password, true, store),
    /already exists/,
  );
  await assert.rejects(
    DeviceVault.open(draft, "short", false, store),
    /12 and 200/,
  );
});
