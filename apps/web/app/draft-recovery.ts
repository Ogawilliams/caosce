import { z } from "zod";

const score = z
  .object({ criterionId: z.uuid(), score: z.number().int().min(0).max(1000) })
  .strict();
export const pendingSchema = z
  .object({
    submit: z.boolean(),
    body: z
      .object({
        version: z.number().int().nonnegative(),
        stationVersion: z.number().int().positive(),
        operationId: z.uuid(),
        scores: z.array(score).max(100),
        comment: z.string().max(2000),
      })
      .strict(),
  })
  .strict();
export type Pending = z.infer<typeof pendingSchema>;
export const recoverySchema = z
  .object({
    format: z.literal("CAOSCE_DRAFT_V1"),
    origin: z.string().max(300),
    examinerId: z.uuid(),
    stationId: z.uuid(),
    candidateId: z.uuid(),
    stationVersion: z.number().int().positive(),
    version: z.number().int().nonnegative(),
    savedAt: z.iso.datetime(),
    scores: z
      .record(z.uuid(), z.string().regex(/^(|\d{1,4})$/))
      .refine((v) => Object.keys(v).length <= 100),
    comment: z.string().max(2000),
    pending: pendingSchema.nullable(),
  })
  .strict();
export type RecoveryDraft = z.infer<typeof recoverySchema>;
export const MAX_RECOVERY_BYTES = 128 * 1024;
const iterations = 600000;
const aad = new TextEncoder().encode(
  "CAOSCE_DRAFT_V1:AES-256-GCM:PBKDF2-SHA256:600000",
);
const envelopeSchema = z
  .object({
    format: z.literal("CAOSCE_ENCRYPTED_DRAFT_V1"),
    salt: z.string().regex(/^[0-9a-f]{32}$/),
    iv: z.string().regex(/^[0-9a-f]{24}$/),
    ciphertext: z
      .string()
      .regex(/^[0-9a-f]+$/)
      .max(MAX_RECOVERY_BYTES),
  })
  .strict();
function hex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
function bytes(value: string) {
  if (value.length % 2) throw new Error("Invalid recovery file.");
  return Uint8Array.from(value.match(/../g) ?? [], (b) => parseInt(b, 16));
}
async function key(password: string, salt: Uint8Array<ArrayBuffer>) {
  if (password.length < 12 || password.length > 200)
    throw new Error("Use a recovery password between 12 and 200 characters.");
  if (!globalThis.crypto?.subtle)
    throw new Error(
      "Encrypted recovery requires HTTPS or localhost in a supported browser.",
    );
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function encryptDraft(draft: RecoveryDraft, password: string) {
  const payload = recoverySchema.parse(draft);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad, tagLength: 128 },
    await key(password, salt),
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  return JSON.stringify({
    format: "CAOSCE_ENCRYPTED_DRAFT_V1",
    salt: hex(salt),
    iv: hex(iv),
    ciphertext: hex(new Uint8Array(ciphertext)),
  });
}
export async function decryptDraft(
  text: string,
  password: string,
): Promise<RecoveryDraft> {
  if (text.length > MAX_RECOVERY_BYTES)
    throw new Error("Recovery file is too large.");
  try {
    const envelope = envelopeSchema.parse(JSON.parse(text));
    const plaintext = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: bytes(envelope.iv),
        additionalData: aad,
        tagLength: 128,
      },
      await key(password, bytes(envelope.salt)),
      bytes(envelope.ciphertext),
    );
    return recoverySchema.parse(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plaintext)),
    );
  } catch {
    throw new Error(
      "Cannot unlock this recovery file. Check the password and file.",
    );
  }
}
export function validateRecovery(
  draft: RecoveryDraft,
  current: {
    origin: string;
    examinerId: string;
    stationId: string;
    candidateId: string;
    stationVersion: number;
    version: number;
    canEdit: boolean;
    allowComments: boolean;
    criteria: { id: string; maxScore: number }[];
  },
) {
  recoverySchema.parse(draft);
  if (
    ["origin", "examinerId", "stationId", "candidateId", "stationVersion"].some(
      (k) =>
        draft[k as keyof RecoveryDraft] !== current[k as keyof typeof current],
    )
  )
    throw new Error(
      "This file belongs to a different account, server, candidate or checklist revision.",
    );
  // A pending request may already have committed. Preserve its original receipt key
  // and let the server authorize/replay it; never turn it into a fresh write.
  if (!draft.pending && (!current.canEdit || draft.version !== current.version))
    throw new Error(
      "The server assessment has changed or is locked. Recovery cannot replace it.",
    );
  const values = draft.pending
    ? Object.fromEntries(
        draft.pending.body.scores.map((s) => [s.criterionId, String(s.score)]),
      )
    : draft.scores;
  if (
    draft.pending &&
    (draft.pending.body.version !== draft.version ||
      draft.pending.body.stationVersion !== draft.stationVersion ||
      new Set(draft.pending.body.scores.map((s) => s.criterionId)).size !==
        draft.pending.body.scores.length)
  )
    throw new Error("The pending recovery request is inconsistent.");
  for (const [id, value] of Object.entries(values)) {
    const criterion = current.criteria.find((c) => c.id === id);
    if (
      !criterion ||
      (value !== "" &&
        (!Number.isInteger(Number(value)) ||
          Number(value) > criterion.maxScore))
    )
      throw new Error("The recovered scores do not match this checklist.");
  }
  const comment = draft.pending?.body.comment ?? draft.comment;
  if (!current.allowComments && comment)
    throw new Error("Comments are disabled for this examination.");
  return { scores: values, comment, pending: draft.pending };
}
