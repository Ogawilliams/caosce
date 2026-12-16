import { z } from "zod";
export const createExamination = z
  .object({
    title: z.string().trim().min(3).max(160),
    programmeCode: z.enum(["NURSING", "MIDWIFERY"]),
    academicSession: z
      .string()
      .regex(/^\d{4}\/\d{4}$/)
      .refine((v) => Number(v.slice(5)) === Number(v.slice(0, 4)) + 1),
    markingMode: z.enum(["SINGLE", "DUAL"]),
    candidateCapacity: z.number().int().min(1).max(5000).default(100),
    devicePolicy: z
      .enum(["MANAGED_ONLY", "INVIGILATOR_APPROVED"])
      .default("MANAGED_ONLY"),
    navigationPolicy: z.literal("SEQUENTIAL").default("SEQUENTIAL"),
  })
  .strict();
