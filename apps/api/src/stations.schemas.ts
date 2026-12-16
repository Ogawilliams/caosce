import { mcqSchema } from "./mcq";
import { z } from "zod";
export const criterionSchema = z
  .object({
    id: z.uuid().optional(),
    label: z.string().trim().min(2).max(500),
    kind: z.enum(["BINARY", "RATING"]),
    maxScore: z.number().int().min(1).max(1000),
    weight: z.number().int().min(1).max(10000),
    criticalFail: z.boolean(),
    criticalThreshold: z.number().int().min(0).default(0),
  })
  .strict()
  .superRefine((v, c) => {
    if (v.kind === "BINARY" && v.maxScore !== 1)
      c.addIssue({
        code: "custom",
        message: "Binary criteria have a maximum score of 1.",
      });
    if (v.criticalThreshold >= v.maxScore)
      c.addIssue({
        code: "custom",
        message: "Critical threshold must be below the maximum score.",
      });
  });
const fields = {
  code: z
    .string()
    .trim()
    .min(1)
    .max(30)
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/)
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2).max(160),
  stationType: z.enum(["ASSESSED", "QUESTION", "REST"]),
  position: z.number().int().min(1).max(1000),
  durationSeconds: z.number().int().min(30).max(7200),
  candidateInstructions: z.string().trim().max(10000),
  examinerInstructions: z.string().trim().max(10000),
  competencies: z.string().trim().max(2000),
  weight: z.number().int().min(0).max(10000),
  criteria: z.array(criterionSchema).max(100),
  resultWeight: z.number().int().min(1).max(10000).optional(),
  mcq: mcqSchema.nullable().optional(),
  maximumMark: z.number().int().min(1).max(1000).optional(),
};
function validate(
  v: {
    stationType: string;
    weight: number;
    criteria: { id?: string }[];
    candidateInstructions: string;
    mcq?: unknown;
  },
  c: z.RefinementCtx,
) {
  if (v.stationType === "REST" && (v.criteria.length || v.weight !== 0))
    c.addIssue({
      code: "custom",
      message: "Rest stations have no criteria and a weight of zero.",
    });
  if (v.stationType === "ASSESSED" && v.weight < 1)
    c.addIssue({
      code: "custom",
      message: "Procedure stations need a positive station weight.",
    });
  if (
    v.stationType === "QUESTION" &&
    (v.criteria.length || v.weight !== 0 || !v.candidateInstructions.trim())
  )
    c.addIssue({
      code: "custom",
      message:
        "Question stations require a question prompt, no examiner checklist and zero checklist weight.",
    });
  if (v.mcq && v.stationType !== "QUESTION")
    c.addIssue({
      code: "custom",
      message: "Only Question stations accept an answer key.",
    });
  const ids = v.criteria.map((x) => x.id).filter(Boolean);
  if (new Set(ids).size !== ids.length)
    c.addIssue({
      code: "custom",
      message: "Criterion identifiers must be unique.",
    });
}
export const stationSchema = z.object(fields).strict().superRefine(validate);
export const stationUpdateSchema = z
  .object({
    ...fields,
    version: z.number().int().positive(),
    active: z.boolean(),
  })
  .strict()
  .superRefine(validate);
export const scorePreviewSchema = z
  .object({
    version: z.number().int().positive(),
    scores: z
      .array(
        z
          .object({
            criterionId: z.uuid(),
            score: z.number().int().min(0).max(1000),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();

export const stationShellSchema = z
  .object({
    code: fields.code,
    name: fields.name,
    stationType: z.enum(["ASSESSED", "QUESTION"]),
    position: z.number().int().min(1).max(6),
  })
  .strict();
