import { z } from "zod";
import { RecoveryDraft, recoverySchema } from "./draft-recovery";

const encryptedSchema = z
  .object({
    iv: z.string().regex(/^[0-9a-f]{24}$/),
    data: z
      .string()
      .regex(/^[0-9a-f]+$/)
      .max(128 * 1024),
  })
  .strict();
export const recordSchema = z
  .object({
    format: z.literal("CAOSCE_DEVICE_V1"),
    revision: z.number().int().nonnegative(),
    generation: z.uuid(),
    salt: z.string().regex(/^[0-9a-f]{32}$/),
    verifier: encryptedSchema,
    payload: encryptedSchema.nullable(),
  })
  .strict();
export type VaultRecord = z.infer<typeof recordSchema>;
export interface VaultStore {
  read(id: string): Promise<VaultRecord | undefined>;
  replace(
    id: string,
    expected: string | null,
    value: VaultRecord | null,
  ): Promise<void>;
}
export const VAULT_DB = "caosce-encrypted-drafts-v1";
export class DeviceConflict extends Error {
  constructor() {
    super(
      "Another tab changed this device copy. Lock and unlock it again to review the latest copy.",
    );
  }
}
export const browserVaultStore: VaultStore = {
  async read(id) {
    return transact("readonly", (store) => store.get(id));
  },
  async replace(id, expected, value) {
    await transact(
      "readwrite",
      (store) => {
        const request = store.get(id);
        request.onsuccess = () => {
          const current = request.result;
          if (
            (current ? `${current.generation}:${current.revision}` : null) !==
            expected
          ) {
            store.transaction.abort();
            return;
          }
          if (value) store.put(value, id);
          else store.delete(id);
        };
        return request;
      },
      true,
    );
  },
};
async function transact(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest,
  conflict = false,
): Promise<any> {
  if (!globalThis.indexedDB)
    throw new Error("This browser cannot store encrypted device drafts.");
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(VAULT_DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("drafts");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () =>
      reject(new Error("Device storage could not be opened."));
    open.onblocked = () =>
      reject(
        new Error("Close other CAOSCE tabs before enabling device storage."),
      );
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("drafts", mode);
      const request = action(tx.objectStore("drafts"));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () =>
        reject(
          conflict && !tx.error
            ? new DeviceConflict()
            : new Error(
                "Device save failed. Storage may be unavailable or full. Keep this tab open or download a recovery file.",
              ),
        );
      tx.onerror = () => {};
    });
  } finally {
    db.close();
  }
}
function hex(value: Uint8Array) {
  return Array.from(value, (b) => b.toString(16).padStart(2, "0")).join("");
}
function bytes(value: string) {
  return Uint8Array.from(value.match(/../g) ?? [], (v) => parseInt(v, 16));
}
export async function vaultId(
  scope: Pick<
    RecoveryDraft,
    "origin" | "examinerId" | "stationId" | "candidateId"
  >,
) {
  const input = JSON.stringify([
    scope.origin,
    scope.examinerId,
    scope.stationId,
    scope.candidateId,
  ]);
  return hex(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input)),
    ),
  );
}
export class DeviceVault {
  private queue: Promise<unknown> = Promise.resolve();
  private constructor(
    private id: string,
    private record: VaultRecord,
    private key: CryptoKey | null,
    private store: VaultStore,
  ) {}
  static async open(
    scope: RecoveryDraft,
    password: string,
    create: boolean,
    store: VaultStore = browserVaultStore,
  ) {
    if (!globalThis.crypto?.subtle)
      throw new Error("Encrypted drafts require HTTPS or localhost.");
    if (password.length < 12 || password.length > 200)
      throw new Error("Use a device password between 12 and 200 characters.");
    const id = await vaultId(scope);
    let record = await store.read(id);
    if (create && record)
      throw new Error(
        "A device copy already exists. Unlock it to review before editing.",
      );
    if (!create && !record)
      throw new Error(
        "There is no device copy for this account and assessment yet. Choose Enable automatic draft saving.",
      );
    if (record) record = recordSchema.parse(record);
    const salt = record
      ? bytes(record.salt)
      : crypto.getRandomValues(new Uint8Array(16));
    const material = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(password),
      "PBKDF2",
      false,
      ["deriveKey"],
    );
    const key = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
    const vault = new DeviceVault(
      id,
      record ?? {
        format: "CAOSCE_DEVICE_V1",
        revision: 0,
        generation: crypto.randomUUID(),
        salt: hex(salt),
        verifier: { iv: "", data: "" },
        payload: null,
      },
      key,
      store,
    );
    if (record) {
      try {
        if ((await vault.decrypt(record.verifier)) !== "CAOSCE_DEVICE_V1")
          throw new Error();
      } catch {
        vault.lock();
        throw new Error(
          "Cannot unlock the device copy. Check its password; do not delete it if you still need the draft.",
        );
      }
    } else {
      vault.record.verifier = await vault.encrypt("CAOSCE_DEVICE_V1");
      await store.replace(id, null, vault.record);
    }
    return vault;
  }
  private async encrypt(text: string) {
    if (!this.key) throw new Error("Device copy is locked.");
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: new TextEncoder().encode(`CAOSCE_DEVICE_V1:${this.id}`),
        tagLength: 128,
      },
      this.key,
      new TextEncoder().encode(text),
    );
    return { iv: hex(iv), data: hex(new Uint8Array(data)) };
  }
  private async decrypt(payload: VaultRecord["verifier"]) {
    if (!this.key) throw new Error("Device copy is locked.");
    const result = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: bytes(payload.iv),
        additionalData: new TextEncoder().encode(`CAOSCE_DEVICE_V1:${this.id}`),
        tagLength: 128,
      },
      this.key,
      bytes(payload.data),
    );
    return new TextDecoder("utf-8", { fatal: true }).decode(result);
  }
  async load(): Promise<RecoveryDraft | null> {
    return this.record.payload
      ? recoverySchema.parse(
          JSON.parse(await this.decrypt(this.record.payload)),
        )
      : null;
  }
  private enqueue(action: () => Promise<void>) {
    const next = this.queue.then(action);
    this.queue = next.catch(() => {});
    return next;
  }
  save(draft: RecoveryDraft) {
    return this.enqueue(async () => {
      if (!this.key) throw new Error("Device copy is locked.");
      const result = recoverySchema.safeParse(draft);
      if (!result.success)
        throw new Error(
          "Device draft could not be saved. Use whole-number scores and comments within the displayed limits.",
        );
      const parsed = result.data;
      if ((await vaultId(parsed)) !== this.id)
        throw new Error("Device draft belongs to another assessment.");
      const payload = await this.encrypt(JSON.stringify(parsed));
      const record = {
        ...this.record,
        revision: this.record.revision + 1,
        payload,
      };
      await this.store.replace(
        this.id,
        `${this.record.generation}:${this.record.revision}`,
        record,
      );
      this.record = record;
    });
  }
  clear() {
    return this.enqueue(async () => {
      if (!this.key) throw new Error("Device copy is locked.");
      const record = {
        ...this.record,
        revision: this.record.revision + 1,
        payload: null,
      };
      await this.store.replace(
        this.id,
        `${this.record.generation}:${this.record.revision}`,
        record,
      );
      this.record = record;
    });
  }
  forget() {
    return this.enqueue(async () => {
      if (!this.key)
        throw new Error("Unlock the device copy before deleting it.");
      await this.store.replace(
        this.id,
        `${this.record.generation}:${this.record.revision}`,
        null,
      );
      this.lock();
    });
  }
  lock() {
    this.key = null;
  }
}
