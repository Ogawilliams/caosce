import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Inject,
  Module,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { PoolClient } from "pg";
import { Database } from "./db";
import {
  AuthRequest,
  IdentityModule,
  requirePermission,
  SessionGuard,
} from "./access";
import { tokenHash } from "./security";
import { parse } from "./people.schemas";
export const questionReviewInput = z
  .object({
    version: z.number().int().min(0),
    operationId: z.uuid(),
    proposedScore: z.number().int().min(0).max(1000),
    maximumScore: z.number().int().min(1).max(1000),
    feedback: z.string().trim().min(3).max(4000),
  })
  .strict()
  .refine((v) => v.proposedScore <= v.maximumScore, {
    message: "Proposed score cannot exceed the maximum.",
  });
@Controller("api")
@UseGuards(SessionGuard)
export class QuestionReviewsController {
  constructor(@Inject(Database) private db: Database) {}
  private async staff(c: PoolClient, req: AuthRequest) {
    requirePermission(req, "exam:control");
    const { rowCount } = await c.query(
      `SELECT u.id FROM users u JOIN sessions s ON s.user_id=u.id
   WHERE u.id=$1 AND s.token_hash=$2 AND s.expires_at>clock_timestamp() AND u.active
   AND u.role IN ('SUPER_ADMIN','EXAM_ADMIN') FOR SHARE OF u,s`,
      [req.principal.id, tokenHash(req.cookies.caosce_session)],
    );
    if (!rowCount) throw new UnauthorizedException();
  }
  @Get("examinations/:id/question-responses") async list(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.db.transaction(async (c) => {
      await this.staff(c, req);
      if (
        !(await c.query("SELECT id FROM examinations WHERE id=$1", [id]))
          .rowCount
      )
        throw new NotFoundException("Examination not found.");
      return (
        await c.query(
          `SELECT sa.attempt_id,sa.position,sa.snapshot,sa.response,sa.outcome,sa.finished_at,
    (SELECT to_jsonb(q) FROM question_auto_scores q WHERE q.attempt_id=sa.attempt_id AND q.position=sa.position) AS automatic_score,
    a.candidate_snapshot, COALESCE((SELECT jsonb_agg((to_jsonb(r)-'request_hash'-'operation_id') || jsonb_build_object('reviewer_name',u.display_name) ORDER BY r.version DESC)
    FROM question_reviews r JOIN users u ON u.id=r.actor_id WHERE r.attempt_id=sa.attempt_id AND r.position=sa.position),'[]'::jsonb) AS reviews
    FROM candidate_station_attempts sa JOIN candidate_attempts a ON a.id=sa.attempt_id
    WHERE sa.examination_id=$1 AND sa.snapshot->>'stationType'='QUESTION'
    AND sa.finished_at IS NOT NULL AND sa.outcome IN ('COMPLETED','TIMEOUT')
    ORDER BY sa.finished_at,sa.attempt_id,sa.position`,
          [id],
        )
      ).rows;
    });
  }
  @Post(
    "examinations/:id/attempts/:attemptId/stations/:position/question-review",
  )
  @HttpCode(200)
  async save(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("attemptId", new ParseUUIDPipe()) attemptId: string,
    @Param("position", ParseIntPipe) position: number,
    @Body() body: unknown,
  ) {
    const v = parse(questionReviewInput, body);
    return this.db.transaction(async (c) => {
      await this.staff(c, req);
      await c.query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1, 7729))",
        [`${req.principal.id}:${v.operationId}`],
      );
      const {
        rows: [station],
      } = await c.query(
        `SELECT * FROM candidate_station_attempts
    WHERE examination_id=$1 AND attempt_id=$2 AND position=$3 FOR UPDATE`,
        [id, attemptId, position],
      );
      if (!station) throw new NotFoundException("Candidate station not found.");
      if (
        station.snapshot.stationType !== "QUESTION" ||
        !station.finished_at ||
        !["COMPLETED", "TIMEOUT"].includes(station.outcome)
      )
        throw new BadRequestException(
          "Only finalized Question-station answers can be reviewed.",
        );
      if (station.snapshot.mcq)
        throw new BadRequestException(
          "Multiple-choice Question stations are scored automatically; manual scores cannot replace their answer key.",
        );
      const hash = tokenHash(JSON.stringify({ id, attemptId, position, ...v }));
      const {
        rows: [replay],
      } = await c.query(
        "SELECT * FROM question_reviews WHERE actor_id=$1 AND operation_id=$2",
        [req.principal.id, v.operationId],
      );
      if (replay) {
        if (replay.request_hash !== hash)
          throw new ConflictException(
            "This review request identifier was already used for different content.",
          );
        return { ok: true, version: replay.version, id: replay.id };
      }
      const {
        rows: [current],
      } = await c.query(
        "SELECT COALESCE(max(version),0)::int AS version FROM question_reviews WHERE attempt_id=$1 AND position=$2",
        [attemptId, position],
      );
      if (current.version !== v.version)
        throw new ConflictException(
          "This answer review changed. Refresh and review the latest entries.",
        );
      const reviewId = randomUUID();
      await c.query(
        `INSERT INTO question_reviews(id,attempt_id,position,version,actor_id,operation_id,request_hash,proposed_score,maximum_score,feedback)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          reviewId,
          attemptId,
          position,
          v.version + 1,
          req.principal.id,
          v.operationId,
          hash,
          v.proposedScore,
          v.maximumScore,
          v.feedback,
        ],
      );
      await c.query(
        "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,'QUESTION_REVIEW_SAVED',$3,$4)",
        [
          randomUUID(),
          req.principal.id,
          reviewId,
          JSON.stringify({
            examinationId: id,
            attemptId,
            position,
            version: v.version + 1,
            proposedScore: v.proposedScore,
            maximumScore: v.maximumScore,
          }),
        ],
      );
      return { ok: true, version: v.version + 1, id: reviewId };
    });
  }
}
@Module({ imports: [IdentityModule], controllers: [QuestionReviewsController] })
export class QuestionReviewsModule {}
