import { z } from "zod";
export const assessmentInput = z
  .object({
    version: z.number().int().min(0),
    stationVersion: z.number().int().positive(),
    operationId: z.uuid(),
    scores: z
      .array(
        z
          .object({
            criterionId: z.uuid(),
            score: z.number().int().min(0).max(1000),
          })
          .strict(),
      )
      .max(100),
    comment: z.string().max(2000).default(""),
  })
  .strict();
export const markingControlInput = z
  .object({
    version: z.number().int().positive(),
    operationId: z.uuid(),
    action: z.enum(["OPEN", "PAUSE", "RESUME", "CLOSE"]),
    reason: z.string().trim().min(3).max(1000),
    allowComments: z.boolean().optional(),
  })
  .strict();
