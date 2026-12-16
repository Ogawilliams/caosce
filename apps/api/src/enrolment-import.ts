import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  HttpCode,
  Inject,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { PoolClient } from "pg";
import { z } from "zod";
import { Database } from "./db";
import {
  AuthRequest,
  IdentityModule,
  requirePermission,
  SessionGuard,
} from "./access";
import { candidateSchema, enrolSchema, parse } from "./people.schemas";
import { importPreviewInput, readCsv } from "./candidate-import.schemas";
import { tokenHash } from "./security";
const commitInput = importPreviewInput
  .extend({
    version: z.number().int().positive(),
    previewHash: z.string().regex(/^[a-f0-9]{64}$/),
    operationId: z.uuid(),
  })
  .strict();
const rowSchema = z
  .object({
    matricNumber: candidateSchema.shape.matricNumber,
    examinationNumber: enrolSchema.shape.examinationNumber,
  })
  .strict();
export function readEnrolmentCsv(csv: string) {
  return readCsv(csv, ["matricNumber", "examinationNumber"]).map((r) => {
    const v = rowSchema.safeParse(r.values);
    return {
      ...r,
      values: v.success ? v.data : r.values,
      errors: r.errors.length
        ? r.errors
        : v.success
          ? []
          : v.error.issues.map((e) => `${e.path.join(".")}: ${e.message}`),
    };
  });
}
@Controller("api/examinations/:id/candidate-import")
@UseGuards(SessionGuard)
export class EnrolmentImportController {
  constructor(@Inject(Database) private db: Database) {}
  private async staff(c: PoolClient, req: AuthRequest) {
    requirePermission(req, "people:manage");
    if (
      !(
        await c.query(
          "SELECT u.id FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.id=$1 AND s.token_hash=$2 AND s.expires_at>clock_timestamp() AND u.active AND u.role IN ('SUPER_ADMIN','EXAM_ADMIN') FOR SHARE OF u,s",
          [req.principal.id, tokenHash(req.cookies.caosce_session)],
        )
      ).rowCount
    )
      throw new UnauthorizedException();
  }
  private hash(id: string, version: number, csv: string) {
    return tokenHash(JSON.stringify({ examinationId: id, version, csv }));
  }
  private async examination(c: PoolClient, id: string, write: boolean) {
    const exam = (
      await c.query(
        `SELECT * FROM examinations WHERE id=$1 ${write ? "FOR UPDATE" : "FOR SHARE"}`,
        [id],
      )
    ).rows[0];
    if (!exam) throw new NotFoundException("Examination not found.");
    return exam;
  }
  private async inspect(c: PoolClient, exam: any, csv: string, lock: boolean) {
    if (exam.status !== "DRAFT")
      throw new ConflictException(
        "Candidate assignments can only be imported into a draft examination.",
      );
    let rows: ReturnType<typeof readEnrolmentCsv>;
    try {
      rows = readEnrolmentCsv(csv);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    const matrics = rows.map((r) => r.values.matricNumber.trim().toUpperCase()),
      numbers = rows.map((r) =>
        r.values.examinationNumber.trim().toUpperCase(),
      );
    const candidates = (
      await c.query(
        `SELECT * FROM candidates WHERE matric_number=ANY($1::text[]) ORDER BY id ${lock ? "FOR UPDATE" : ""}`,
        [matrics],
      )
    ).rows;
    const byMatric = new Map(candidates.map((r) => [r.matric_number, r]));
    const assignments = (
      await c.query(
        "SELECT * FROM candidate_enrolments WHERE examination_id=$1",
        [exam.id],
      )
    ).rows;
    const byCandidate = new Map(assignments.map((r) => [r.candidate_id, r]));
    const byNumber = new Map(assignments.map((r) => [r.examination_number, r]));
    const current = assignments.filter((r) => r.active).length;
    const checked = rows.map((r, i) => {
      const candidate = byMatric.get(matrics[i]),
        prior = candidate ? byCandidate.get(candidate.id) : undefined,
        owner = byNumber.get(numbers[i]);
      const errors = [...r.errors];
      if (matrics.indexOf(matrics[i]) !== matrics.lastIndexOf(matrics[i]))
        errors.push("Matriculation number is duplicated in this file.");
      if (numbers.indexOf(numbers[i]) !== numbers.lastIndexOf(numbers[i]))
        errors.push("Examination number is duplicated in this file.");
      if (!candidate)
        errors.push(
          "Candidate is not registered. Register the candidate first.",
        );
      else {
        if (!candidate.active) errors.push("Candidate is inactive.");
        if (
          candidate.programme_code !== exam.programme_code ||
          candidate.academic_session !== exam.academic_session
        )
          errors.push(
            "Candidate programme or academic session does not match this examination.",
          );
        if (prior?.active)
          errors.push("Candidate is already assigned to this examination.");
      }
      if (owner && owner.candidate_id !== candidate?.id)
        errors.push(
          "Examination number is already reserved, including inactive assignments.",
        );
      return {
        row: r.row,
        matricNumber: matrics[i],
        examinationNumber: numbers[i],
        fullName: candidate?.full_name ?? "",
        candidateId: candidate?.id ?? null,
        reactivating: !!prior && !prior.active,
        errors,
      };
    });
    const errors =
      current + checked.length > exam.candidate_capacity
        ? [
            `Capacity exceeded: ${current} assigned plus ${checked.length} new assignments exceeds the ${exam.candidate_capacity} candidate limit.`,
          ]
        : [];
    return {
      previewHash: this.hash(exam.id, exam.version, csv),
      version: exam.version,
      total: checked.length,
      valid: checked.filter((r) => !r.errors.length).length,
      ready: !errors.length && checked.every((r) => !r.errors.length),
      current,
      capacity: exam.candidate_capacity,
      errors,
      rows: checked,
    };
  }
  @Post("preview") @HttpCode(200) async preview(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
  ) {
    requirePermission(req, "people:manage");
    const v = parse(importPreviewInput, body);
    return this.db.transaction(async (c) => {
      await this.staff(c, req);
      const exam = await this.examination(c, id, false);
      return this.inspect(c, exam, v.csv, false);
    });
  }
  @Post("commit") @HttpCode(200) async commit(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
  ) {
    requirePermission(req, "people:manage");
    const v = parse(commitInput, body),
      hash = this.hash(id, v.version, v.csv);
    if (hash !== v.previewHash)
      throw new ConflictException(
        "The examination or CSV changed. Preview again.",
      );
    try {
      return await this.db.transaction(async (c) => {
        await this.staff(c, req);
        const exam = await this.examination(c, id, true);
        await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
          `enrolment-import:${v.operationId}`,
        ]);
        const prior = (
          await c.query("SELECT * FROM enrolment_imports WHERE id=$1", [
            v.operationId,
          ])
        ).rows[0];
        if (prior) {
          if (
            prior.actor_id !== req.principal.id ||
            prior.examination_id !== id ||
            prior.request_hash !== hash
          )
            throw new ConflictException(
              "This import reference belongs to another request.",
            );
          return prior.receipt;
        }
        if (exam.version !== v.version)
          throw new ConflictException(
            "The examination changed. Preview the assignments again.",
          );
        const report = await this.inspect(c, exam, v.csv, true);
        if (!report.ready)
          throw new BadRequestException({
            message:
              "Nothing assigned. Correct the reported errors or capacity and preview again.",
            errors: report.errors,
            rows: report.rows.filter((r) => r.errors.length),
          });
        for (const r of report.rows) {
          await c.query(
            "INSERT INTO candidate_enrolments(examination_id,candidate_id,examination_number,assigned_by) VALUES($1,$2,$3,$4) ON CONFLICT(examination_id,candidate_id) DO UPDATE SET active=true,examination_number=excluded.examination_number,assigned_by=excluded.assigned_by,assigned_at=now()",
            [id, r.candidateId, r.examinationNumber, req.principal.id],
          );
          await c.query(
            "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,'CANDIDATE_ASSIGNED',$3,$4)",
            [
              randomUUID(),
              req.principal.id,
              id,
              JSON.stringify({
                candidateId: r.candidateId,
                examinationNumber: r.examinationNumber,
                importId: v.operationId,
                reactivated: r.reactivating,
              }),
            ],
          );
        }
        const receipt = {
          importId: v.operationId,
          examinationId: id,
          assigned: report.total,
          reactivated: report.rows.filter((r) => r.reactivating).length,
        };
        await c.query(
          "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,'CANDIDATE_ASSIGNMENTS_IMPORTED',$3,$4)",
          [
            randomUUID(),
            req.principal.id,
            id,
            JSON.stringify({ ...receipt, requestHash: hash }),
          ],
        );
        await c.query(
          "INSERT INTO enrolment_imports(id,actor_id,examination_id,request_hash,receipt) VALUES($1,$2,$3,$4,$5)",
          [v.operationId, req.principal.id, id, hash, JSON.stringify(receipt)],
        );
        return receipt;
      });
    } catch (e) {
      if ((e as { code?: string }).code === "23505")
        throw new ConflictException(
          "An assignment or examination number changed. Nothing assigned; preview again.",
        );
      throw e;
    }
  }
}
@Module({ imports: [IdentityModule], controllers: [EnrolmentImportController] })
export class EnrolmentImportModule {}
