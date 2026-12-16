import {
  Body,
  ConflictException,
  Controller,
  Get,
  Inject,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { PoolClient } from "pg";
import { randomUUID } from "node:crypto";
import { Database } from "./db";
import {
  AuthRequest,
  IdentityModule,
  requirePermission,
  SessionGuard,
} from "./access";
import { tokenHash } from "./security";
import { parse } from "./people.schemas";
import { mcqSchema } from "./mcq";
export const bankQuestionInput = z
  .object({
    code: z
      .string()
      .trim()
      .min(1)
      .max(30)
      .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/)
      .transform((v) => v.toUpperCase()),
    title: z.string().trim().min(2).max(160),
    programmeCode: z.enum(["NURSING", "MIDWIFERY"]),
    competency: z.string().trim().max(2000),
    prompt: z.string().trim().min(2).max(10000),
    mcq: mcqSchema,
  })
  .strict();
const updateInput = bankQuestionInput
  .extend({ version: z.number().int().positive(), active: z.boolean() })
  .strict();
const filterInput = z
  .object({
    search: z.string().trim().max(100).default(""),
    programme: z.enum(["NURSING", "MIDWIFERY"]).optional(),
    status: z.enum(["ACTIVE", "ARCHIVED", "ALL"]).default("ACTIVE"),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
@Controller("api/question-bank")
@UseGuards(SessionGuard)
export class QuestionBankController {
  constructor(@Inject(Database) private db: Database) {}
  private async staff(c: PoolClient, req: AuthRequest) {
    requirePermission(req, "station:manage");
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
  private async write<T>(fn: (c: PoolClient) => Promise<T>) {
    try {
      return await this.db.transaction(fn);
    } catch (e) {
      if ((e as { code?: string }).code === "23505")
        throw new ConflictException(
          "This question code is already in use, including archived questions.",
        );
      throw e;
    }
  }
  private async record(
    c: PoolClient,
    req: AuthRequest,
    row: any,
    action: string,
  ) {
    const revision = {
      ...row.document,
      active: row.active,
      version: row.version,
    };
    await c.query(
      "INSERT INTO question_bank_revisions(question_id,version,document,actor_id) VALUES($1,$2,$3,$4)",
      [row.id, row.version, JSON.stringify(revision), req.principal.id],
    );
    await c.query(
      "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,$3,$4,$5)",
      [
        randomUUID(),
        req.principal.id,
        action,
        row.id,
        JSON.stringify({
          version: row.version,
          programmeCode: row.programme_code,
          active: row.active,
        }),
      ],
    );
    return row;
  }
  @Get() async list(@Req() req: AuthRequest, @Query() query: unknown) {
    const v = parse(filterInput, query);
    return this.db.transaction(async (c) => {
      await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      await this.staff(c, req);
      const where = `WHERE ($1='' OR strpos(lower(code||' '||(document->>'title')),lower($1))>0 OR strpos(lower(document->>'prompt'),lower($1))>0 OR strpos(lower(document->>'competency'),lower($1))>0) AND ($2::text IS NULL OR programme_code=$2) AND ($3='ALL' OR active=($3='ACTIVE'))`;
      const values = [v.search, v.programme ?? null, v.status];
      const total = Number(
        (
          await c.query(
            `SELECT count(*) AS n FROM question_bank ${where}`,
            values,
          )
        ).rows[0].n,
      );
      const rows = (
        await c.query(
          `SELECT * FROM question_bank ${where} ORDER BY updated_at DESC,id LIMIT $4 OFFSET $5`,
          [...values, v.limit, v.offset],
        )
      ).rows;
      return { items: rows, total, offset: v.offset, limit: v.limit };
    });
  }
  @Post() async create(@Req() req: AuthRequest, @Body() body: unknown) {
    const v = parse(bankQuestionInput, body);
    return this.write(async (c) => {
      await this.staff(c, req);
      const row = (
        await c.query(
          "INSERT INTO question_bank(id,code,programme_code,document) VALUES($1,$2,$3,$4) RETURNING *",
          [randomUUID(), v.code, v.programmeCode, JSON.stringify(v)],
        )
      ).rows[0];
      return this.record(c, req, row, "BANK_QUESTION_CREATED");
    });
  }
  @Patch(":id") async update(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
  ) {
    const v = parse(updateInput, body);
    return this.write(async (c) => {
      await this.staff(c, req);
      const current = (
        await c.query("SELECT * FROM question_bank WHERE id=$1 FOR UPDATE", [
          id,
        ])
      ).rows[0];
      if (!current) throw new NotFoundException("Bank question not found.");
      if (current.version !== v.version)
        throw new ConflictException(
          "This bank question changed. Refresh before editing.",
        );
      const { version, active, ...document } = v;
      const row = (
        await c.query(
          "UPDATE question_bank SET code=$2,programme_code=$3,document=$4,active=$5,version=version+1,updated_at=clock_timestamp() WHERE id=$1 RETURNING *",
          [id, v.code, v.programmeCode, JSON.stringify(document), active],
        )
      ).rows[0];
      return this.record(c, req, row, "BANK_QUESTION_UPDATED");
    });
  }
  @Get(":id/revisions") async revisions(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.db.transaction(async (c) => {
      await this.staff(c, req);
      if (
        !(await c.query("SELECT id FROM question_bank WHERE id=$1", [id]))
          .rowCount
      )
        throw new NotFoundException("Bank question not found.");
      return (
        await c.query(
          "SELECT version,document,actor_id,created_at FROM question_bank_revisions WHERE question_id=$1 ORDER BY version DESC",
          [id],
        )
      ).rows;
    });
  }
}
@Module({ imports: [IdentityModule], controllers: [QuestionBankController] })
export class QuestionBankModule {}
