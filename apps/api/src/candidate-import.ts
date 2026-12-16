import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  HttpCode,
  Inject,
  Module,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { PoolClient } from "pg";
import { Database } from "./db";
import {
  AuthRequest,
  IdentityModule,
  requirePermission,
  SessionGuard,
} from "./access";
import { parse } from "./people.schemas";
import { tokenHash } from "./security";
import {
  importCommitInput,
  importPreviewInput,
  readCandidateCsv,
} from "./candidate-import.schemas";
@Controller("api/candidates/import")
@UseGuards(SessionGuard)
export class CandidateImportController {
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
  private async inspect(c: PoolClient, csv: string) {
    let rows: ReturnType<typeof readCandidateCsv>;
    try {
      rows = readCandidateCsv(csv);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    const counts = new Map<string, number>();
    for (const r of rows) {
      const key = r.values.matricNumber.trim().toUpperCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const existing = new Set(
      (
        await c.query(
          "SELECT matric_number FROM candidates WHERE matric_number=ANY($1::text[])",
          [[...counts.keys()]],
        )
      ).rows.map((r) => r.matric_number),
    );
    for (const r of rows) {
      const key = r.values.matricNumber.trim().toUpperCase();
      if ((counts.get(key) ?? 0) > 1)
        r.errors.push("Matriculation number is duplicated in this file.");
      if (existing.has(key))
        r.errors.push(
          "Matriculation number already exists, including inactive candidates.",
        );
    }
    return {
      previewHash: tokenHash(csv),
      rows: rows.map((r) => ({
        row: r.row,
        values: r.candidate ?? r.values,
        errors: r.errors,
      })),
      total: rows.length,
      valid: rows.filter((r) => !r.errors.length).length,
      ready: rows.every((r) => !r.errors.length),
    };
  }
  @Post("preview") @HttpCode(200) async preview(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    requirePermission(req, "people:manage");
    const v = parse(importPreviewInput, body);
    return this.db.transaction(async (c) => {
      await this.staff(c, req);
      return this.inspect(c, v.csv);
    });
  }
  @Post("commit") @HttpCode(200) async commit(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    requirePermission(req, "people:manage");
    const v = parse(importCommitInput, body);
    if (tokenHash(v.csv) !== v.previewHash)
      throw new ConflictException(
        "The file changed. Preview it again before importing.",
      );
    try {
      return await this.db.transaction(async (c) => {
        await this.staff(c, req);
        await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
          `candidate-import:${v.operationId}`,
        ]);
        const previous = (
          await c.query("SELECT * FROM candidate_imports WHERE id=$1", [
            v.operationId,
          ])
        ).rows[0];
        if (previous) {
          if (
            previous.actor_id !== req.principal.id ||
            previous.request_hash !== v.previewHash
          )
            throw new ConflictException(
              "This import reference belongs to another request.",
            );
          return previous.receipt;
        }
        const report = await this.inspect(c, v.csv);
        if (!report.ready)
          throw new BadRequestException({
            message:
              "Nothing imported. Correct the reported rows and preview the file again.",
            errors: report.rows.filter((r) => r.errors.length),
          });
        const ids: string[] = [];
        for (const r of report.rows) {
          const d = r.values,
            id = randomUUID();
          ids.push(id);
          await c.query(
            "INSERT INTO candidates(id,full_name,matric_number,programme_code,level,academic_session) VALUES($1,$2,$3,$4,$5,$6)",
            [
              id,
              d.fullName,
              d.matricNumber,
              d.programmeCode,
              d.level,
              d.academicSession,
            ],
          );
          await c.query(
            "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,'CANDIDATE_CREATED',$3,$4)",
            [
              randomUUID(),
              req.principal.id,
              id,
              JSON.stringify({
                matricNumber: d.matricNumber,
                programmeCode: d.programmeCode,
                importId: v.operationId,
              }),
            ],
          );
        }
        const receipt = {
          importId: v.operationId,
          imported: ids.length,
          candidateIds: ids,
        };
        await c.query(
          "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,'CANDIDATES_IMPORTED',$3,$4)",
          [
            randomUUID(),
            req.principal.id,
            v.operationId,
            JSON.stringify({ count: ids.length, requestHash: v.previewHash }),
          ],
        );
        await c.query(
          "INSERT INTO candidate_imports(id,actor_id,request_hash,receipt) VALUES($1,$2,$3,$4)",
          [
            v.operationId,
            req.principal.id,
            v.previewHash,
            JSON.stringify(receipt),
          ],
        );
        return receipt;
      });
    } catch (e) {
      if ((e as { code?: string }).code === "23505")
        throw new ConflictException(
          "A matriculation number was registered while importing. Nothing imported; preview the file again.",
        );
      throw e;
    }
  }
}
@Module({ imports: [IdentityModule], controllers: [CandidateImportController] })
export class CandidateImportModule {}
