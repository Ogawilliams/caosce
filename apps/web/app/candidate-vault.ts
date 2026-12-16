import { z } from "zod";
import {
  browserVaultStore,
  recordSchema,
  VaultRecord,
  VaultStore,
} from "./device-vault";
const saveSchema = z
  .object({
    action: z.literal("SAVE"),
    version: z.number().int().positive(),
    operationId: z.uuid(),
    response: z.string().max(8000),
  })
  .strict();
export const candidateDraftSchema = z
  .object({
    format: z.literal("CAOSCE_CANDIDATE_V1"),
    origin: z.url(),
    attemptId: z.uuid(),
    stationCode: z.string().min(1).max(30),
    deadline: z.iso.datetime(),
    version: z.number().int().positive(),
    response: z.string().max(8000),
    pending: saveSchema.nullable(),
  })
  .strict()
  .superRefine((v, c) => {
    if (
      v.pending &&
      (v.pending.response !== v.response || v.pending.version !== v.version)
    )
      c.addIssue({
        code: "custom",
        message: "Pending request does not match the saved answer/version.",
      });
  });
export type CandidateDraft = z.infer<typeof candidateDraftSchema>;
const hex = (v: Uint8Array) =>
  Array.from(v, (b) => b.toString(16).padStart(2, "0")).join("");
const bytes = (v: string) =>
  Uint8Array.from(v.match(/../g) ?? [], (x) => parseInt(x, 16));
export async function candidateVaultId(origin: string, attemptId: string) {
  return hex(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(`CAOSCE_CANDIDATE_V1:${origin}:${attemptId}`),
      ),
    ),
  );
}
export function candidateDraftMatches(
  draft: CandidateDraft,
  current: {
    origin: string;
    attemptId: string;
    stationCode: string;
    deadline: string | null;
    version: number;
    phase: string;
    remainingMs: number;
  },
) {
  if (draft.origin !== current.origin || draft.attemptId !== current.attemptId)
    return "This device copy belongs to another examination attempt.";
  if (
    current.phase !== "RUNNING" ||
    current.remainingMs <= 0 ||
    draft.stationCode !== current.stationCode ||
    draft.deadline !== current.deadline
  )
    return "The saved station has ended or changed. Its local answer cannot be restored or submitted.";
  if (!draft.pending && draft.version !== current.version)
    return "The server answer changed. The older device copy will not overwrite it.";
  return null;
}
/** Password stays in memory only; IndexedDB contains ciphertext, salt and verifier. */
export class CandidateVault {
  private queue: Promise<unknown> = Promise.resolve();
  private constructor(
    private id: string,
    private origin: string,
    private attemptId: string,
    private key: CryptoKey | null,
    private record: VaultRecord,
    private store: VaultStore,
  ) {}
  static async open(
    origin: string,
    attemptId: string,
    accessCode: string,
    store: VaultStore = browserVaultStore,
  ) {
    if (!globalThis.crypto?.subtle)
      throw new Error(
        "Encrypted candidate recovery requires HTTPS or localhost.",
      );
    const password = accessCode.trim();
    if (password.length < 12 || password.length > 128)
      throw new Error(
        "Use the candidate's private access code to unlock saved answers.",
      );
    const id = await candidateVaultId(origin, attemptId),
      old = await store.read(id),
      record = old ? recordSchema.parse(old) : null;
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
    const vault = new CandidateVault(
      id,
      origin,
      attemptId,
      key,
      record ?? {
        format: "CAOSCE_DEVICE_V1",
        revision: 0,
        generation: crypto.randomUUID(),
        salt: hex(salt),
        verifier: { iv: "", data: "" },
        payload: null,
      },
      store,
    );
    if (record) {
      try {
        if ((await vault.decrypt(record.verifier)) !== "CAOSCE_CANDIDATE_V1")
          throw new Error();
      } catch {
        vault.lock();
        throw new Error(
          "Saved answers could not be unlocked. Check the private access code; the encrypted copy has been kept.",
        );
      }
    } else {
      vault.record.verifier = await vault.encrypt("CAOSCE_CANDIDATE_V1");
      await store.replace(id, null, vault.record);
    }
    return vault;
  }
  private async encrypt(text: string) {
    if (!this.key) throw new Error("Candidate recovery is locked.");
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: new TextEncoder().encode(
          `CAOSCE_CANDIDATE_V1:${this.id}`,
        ),
      },
      this.key,
      new TextEncoder().encode(text),
    );
    return { iv: hex(iv), data: hex(new Uint8Array(data)) };
  }
  private async decrypt(payload: VaultRecord["verifier"]) {
    if (!this.key) throw new Error("Candidate recovery is locked.");
    return new TextDecoder("utf-8", { fatal: true }).decode(
      await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: bytes(payload.iv),
          additionalData: new TextEncoder().encode(
            `CAOSCE_CANDIDATE_V1:${this.id}`,
          ),
        },
        this.key,
        bytes(payload.data),
      ),
    );
  }
  async load() {
    return this.record.payload
      ? candidateDraftSchema.parse(
          JSON.parse(await this.decrypt(this.record.payload)),
        )
      : null;
  }
  private enqueue(fn: () => Promise<void>) {
    const next = this.queue.then(fn);
    this.queue = next.catch(() => {});
    return next;
  }
  save(value: CandidateDraft) {
    return this.enqueue(async () => {
      const draft = candidateDraftSchema.parse(value);
      if (draft.origin !== this.origin || draft.attemptId !== this.attemptId)
        throw new Error("Device copy belongs to another candidate attempt.");
      const record = {
        ...this.record,
        revision: this.record.revision + 1,
        payload: await this.encrypt(JSON.stringify(draft)),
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
      if (!this.key) throw new Error("Candidate recovery is locked.");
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
  lock() {
    this.key = null;
  }
}
