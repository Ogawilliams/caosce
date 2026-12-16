import { z } from "zod";
import { BadRequestException } from "@nestjs/common";
const identifier = z
  .string()
  .trim()
  .min(2)
  .max(60)
  .regex(/^[A-Za-z0-9][A-Za-z0-9/_-]*$/)
  .transform((v) => v.toUpperCase());
export const candidateSchema = z
  .object({
    fullName: z.string().trim().min(2).max(160),
    matricNumber: identifier,
    programmeCode: z.enum(["NURSING", "MIDWIFERY"]),
    level: z.string().trim().min(1).max(50),
    academicSession: z
      .string()
      .regex(/^\d{4}\/\d{4}$/)
      .refine((v) => Number(v.slice(5)) === Number(v.slice(0, 4)) + 1),
  })
  .strict();
export const candidateUpdateSchema = candidateSchema
  .extend({ version: z.number().int().positive(), active: z.boolean() })
  .strict();
export const examinerSchema = z
  .object({
    displayName: z.string().trim().min(2).max(160),
    username: z
      .string()
      .trim()
      .min(3)
      .max(100)
      .regex(/^[A-Za-z0-9._-]+$/)
      .transform((v) => v.toLowerCase()),
    password: z.string().min(14).max(256),
  })
  .strict();
export const activeSchema = z.object({ active: z.boolean() }).strict();
export const enrolSchema = z
  .object({ candidateId: z.uuid(), examinationNumber: identifier })
  .strict();
export const assignSchema = z.object({ examinerId: z.uuid() }).strict();
export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new BadRequestException(
      result.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; "),
    );
  return result.data;
}

export const candidatePageSchema = z
  .object({
    search: z.string().trim().max(100).default(""),
    programme: z.enum(["NURSING", "MIDWIFERY"]).optional(),
    status: z.enum(["ALL", "ACTIVE", "INACTIVE"]).default("ALL"),
    academicSession: z
      .string()
      .regex(/^\d{4}\/\d{4}$/)
      .refine((v) => Number(v.slice(5)) === Number(v.slice(0, 4)) + 1)
      .optional(),
    eligibleFor: z.uuid().optional(),
    offset: z.coerce.number().int().min(0).max(10000000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
