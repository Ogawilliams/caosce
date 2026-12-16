import { z } from "zod";
export const admissionInput = z
  .object({
    version: z.number().int().nonnegative(),
    identityVerified: z.literal(true),
    deviceApproved: z.literal(true),
    devicePolicy: z.enum(["MANAGED_ONLY", "INVIGILATOR_APPROVED"]),
    deviceReference: z.string().trim().min(3).max(120),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();
export const revokeAdmissionInput = z
  .object({
    version: z.number().int().positive(),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();
const legacyCandidateLoginInput = z
  .object({
    examinationId: z.uuid(),
    examinationNumber: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .transform((v) => v.toUpperCase()),
    accessCode: z.string().trim().min(1).max(128),
  })
  .strict();
export const candidateLoginInput = z.union([
  z
    .object({
      matricNumber: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .transform((v) => v.toUpperCase()),
    })
    .strict(),
  legacyCandidateLoginInput,
]);
const actionBase = {
  version: z.number().int().positive(),
  operationId: z.uuid(),
};
export const candidateActionInput = z.discriminatedUnion("action", [
  z.object({ ...actionBase, action: z.literal("START") }).strict(),
  z
    .object({
      ...actionBase,
      action: z.enum(["SAVE", "FINISH"]),
      response: z.string().max(8000),
    })
    .strict(),
]);
export const candidateControlInput = z.discriminatedUnion("action", [
  z
    .object({
      ...actionBase,
      action: z.enum(["PAUSE", "RESUME", "CANCEL"]),
      reason: z.string().trim().min(3).max(500),
    })
    .strict(),
  z
    .object({
      ...actionBase,
      action: z.literal("EXTEND"),
      seconds: z.number().int().min(1).max(3600),
      reason: z.string().trim().min(3).max(500),
    })
    .strict(),
]);
export function deliveryLimits() {
  const sessions = Number(process.env.CANDIDATE_SESSION_LIMIT ?? 25);
  const hours = Number(process.env.CANDIDATE_ACCESS_HOURS ?? 8);
  if (
    !Number.isInteger(sessions) ||
    sessions < 1 ||
    sessions > 5000 ||
    !Number.isInteger(hours) ||
    hours < 1 ||
    hours > 24
  )
    throw new Error(
      "Invalid candidate delivery limits: sessions 1–5000, access hours 1–24.",
    );
  return { sessions, hours };
}
