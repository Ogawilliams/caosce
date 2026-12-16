import { browserPairingEnabled } from "./station-policy";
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
  Put,
  Post,
  HttpCode,
  Req,
  UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { Database } from "./db";
import {
  AuthRequest,
  IdentityModule,
  requirePermission,
  SessionGuard,
} from "./access";
import {
  attemptCircuitBlockers,
  circuitBlockers,
  STATION_SECONDS,
} from "./circuit";
import { tokenHash } from "./security";
import { parse } from "./people.schemas";
export function rotation(start: number) {
  if (!Number.isInteger(start) || start < 1 || start > 6)
    throw new Error("Starting station must be 1 to 6.");
  return Array.from({ length: 6 }, (_, i) => ((start - 1 + i) % 6) + 1);
}
const startInput = z
  .object({
    version: z.number().int().positive(),
    operationId: z.uuid(),
    readyConfirmed: z.literal(true),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();
const input = z
  .object({
    version: z.number().int().min(0),
    name: z.string().trim().min(2).max(100),
    active: z.boolean(),
    requireStationPairing: z.boolean().optional(),
    members: z
      .array(
        z
          .object({
            candidateId: z.uuid(),
            startPosition: z.number().int().min(1).max(6),
          })
          .strict(),
      )
      .min(1)
      .max(6),
  })
  .strict()
  .superRefine((v, c) => {
    if (
      new Set(v.members.map((m) => m.candidateId)).size !== v.members.length ||
      new Set(v.members.map((m) => m.startPosition)).size !== v.members.length
    )
      c.addIssue({
        code: "custom",
        message: "Use each candidate and starting station only once per team.",
      });
  });
@Controller("api/examinations/:examId/team-plans")
@UseGuards(SessionGuard)
export class TeamPlansController {
  constructor(@Inject(Database) private db: Database) {}
  @Get() async list(
    @Req() req: AuthRequest,
    @Param("examId", new ParseUUIDPipe()) examId: string,
  ) {
    requirePermission(req, "exam:control");
    if (
      !(
        await this.db.pool.query("SELECT 1 FROM examinations WHERE id=$1", [
          examId,
        ])
      ).rowCount
    )
      throw new NotFoundException();
    const plans = (
      await this.db.pool.query(
        "SELECT p.*, (SELECT json_build_object('startedAt',r.started_at,'firstDeadline',r.first_deadline) FROM team_runs r WHERE r.plan_id=p.id) AS run, (SELECT count(*)::int FROM candidate_attempts a WHERE a.team_plan_id=p.id AND a.phase='READY') AS ready_count FROM team_plans p WHERE examination_id=$1 ORDER BY active DESC,lower(name),id",
        [examId],
      )
    ).rows;
    return {
      plans: plans.map((p) => ({
        ...p,
        members: p.members.map((m: any) => ({
          ...m,
          route: rotation(m.startPosition),
        })),
      })),
      executionAvailable: true,
    };
  }
  @Post(":planId/start") @HttpCode(200) async start(
    @Req() req: AuthRequest,
    @Param("examId", new ParseUUIDPipe()) examId: string,
    @Param("planId", new ParseUUIDPipe()) planId: string,
    @Body() body: unknown,
  ) {
    requirePermission(req, "exam:control");
    const v = parse(startInput, body);
    const hash = tokenHash(
      JSON.stringify({ actor: req.principal.id, examId, planId, ...v }),
    );
    return this.db.transaction(async (c) => {
      const exam = (
        await c.query("SELECT * FROM examinations WHERE id=$1 FOR UPDATE", [
          examId,
        ])
      ).rows[0];
      if (!exam) throw new NotFoundException();
      const plan = (
        await c.query(
          "SELECT * FROM team_plans WHERE id=$1 AND examination_id=$2 FOR UPDATE",
          [planId, examId],
        )
      ).rows[0];
      if (!plan) throw new NotFoundException();
      const previous = (
        await c.query("SELECT * FROM team_runs WHERE plan_id=$1", [planId])
      ).rows[0];
      if (previous) {
        if (
          previous.operation_id === v.operationId &&
          previous.request_hash === hash
        )
          return previous.response;
        throw new ConflictException(
          "This team has already started. Refresh its status; it cannot restart.",
        );
      }
      if (
        !plan.active ||
        plan.version !== v.version ||
        plan.members.length !== 6 ||
        new Set(plan.members.map((m: any) => m.startPosition)).size !== 6
      )
        throw new ConflictException(
          "Use the current active complete six-candidate plan.",
        );
      if (exam.status !== "ACTIVE" || !exam.marking_opened_at)
        throw new ConflictException(
          "Open examination marking and validate all six stations first.",
        );
      const stations = (
        await c.query(
          "SELECT position,station_type,duration_seconds,mcq FROM stations WHERE examination_id=$1 AND active",
          [examId],
        )
      ).rows;
      if (circuitBlockers(stations).length)
        throw new ConflictException(
          "The examination no longer matches the six-station protocol.",
        );
      const ids = plan.members.map((m: any) => m.candidateId);
      const attempts = (
        await c.query(
          "SELECT * FROM candidate_attempts WHERE examination_id=$1 AND candidate_id=ANY($2::uuid[]) ORDER BY id FOR UPDATE",
          [examId, ids],
        )
      ).rows;
      if (
        attempts.length !== 6 ||
        attempts.some((a) => a.phase !== "READY" || a.team_plan_id !== planId)
      )
        throw new ConflictException(
          "All six candidates must sign in and wait at Ready before the team starts.",
        );
      for (const a of attempts) {
        const rows = (
          await c.query(
            "SELECT position,snapshot FROM candidate_station_attempts WHERE attempt_id=$1 ORDER BY position",
            [a.id],
          )
        ).rows;
        const member = plan.members.find(
          (m: any) => m.candidateId === a.candidate_id,
        );
        if (
          attemptCircuitBlockers(rows).length ||
          rows[0]?.snapshot.actualPosition !== member.startPosition
        )
          throw new ConflictException(
            "A candidate's frozen route does not match the team plan.",
          );
      }
      const now = (await c.query("SELECT clock_timestamp() AS now")).rows[0]
        .now as Date;
      const end = new Date(now.getTime() + 3600000);
      const eligible = await c.query(
        "SELECT e.candidate_id FROM candidate_enrolments e JOIN candidates ca ON ca.id=e.candidate_id JOIN candidate_admissions ad ON ad.examination_id=e.examination_id AND ad.candidate_id=e.candidate_id JOIN candidate_sessions se ON se.examination_id=e.examination_id AND se.candidate_id=e.candidate_id WHERE e.examination_id=$1 AND e.candidate_id=ANY($2::uuid[]) AND e.active AND ca.active AND ad.active AND ad.expires_at>$3 AND se.expires_at>$3 FOR SHARE OF e,ca,ad,se",
        [examId, ids, end],
      );
      if (eligible.rowCount !== 6)
        throw new ConflictException(
          "All six candidates need active enrolment, admission and a signed-in session covering the full hour.",
        );
      if (browserPairingEnabled() && plan.require_station_pairing) {
        const devices = await c.query(
          "SELECT d.id FROM station_devices d JOIN candidate_sessions se ON se.station_device_id=d.id AND se.station_device_version=d.version JOIN jsonb_array_elements($3::jsonb) m ON (m->>'candidateId')::uuid=se.candidate_id AND (m->>'startPosition')::int=d.position WHERE d.plan_id=$1 AND d.active AND d.token_hash IS NOT NULL AND d.expires_at>$2 AND se.examination_id=$4 AND se.expires_at>$2 FOR SHARE OF d,se",
          [planId, end, JSON.stringify(plan.members), examId],
        );
        if (devices.rowCount !== 6)
          throw new ConflictException(
            "All six candidates must sign in on their correctly paired starting-station browsers, with pairing valid for the full hour.",
          );
      }
      const deadline = new Date(now.getTime() + STATION_SECONDS * 1000);
      for (const a of attempts) {
        await c.query(
          "UPDATE candidate_attempts SET phase='RUNNING',deadline=$2,version=version+1 WHERE id=$1",
          [a.id, deadline],
        );
        await c.query(
          "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,'CANDIDATE_TEAM_STARTED',$3,$4)",
          [
            randomUUID(),
            req.principal.id,
            a.id,
            JSON.stringify({
              examinationId: examId,
              planId,
              startedAt: now,
              deadline,
              operationId: v.operationId,
            }),
          ],
        );
      }
      const response = {
        planId,
        startedAt: now.toISOString(),
        firstDeadline: deadline.toISOString(),
        candidates: 6,
      };
      await c.query(
        "INSERT INTO team_runs(plan_id,operation_id,request_hash,actor_id,started_at,first_deadline,response) VALUES($1,$2,$3,$4,$5,$6,$7)",
        [
          planId,
          v.operationId,
          hash,
          req.principal.id,
          now,
          deadline,
          response,
        ],
      );
      await c.query(
        "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,'TEAM_STARTED',$3,$4)",
        [
          randomUUID(),
          req.principal.id,
          planId,
          JSON.stringify({
            ...response,
            reason: v.reason,
            operationId: v.operationId,
          }),
        ],
      );
      return response;
    });
  }
  @Put(":planId") async save(
    @Req() req: AuthRequest,
    @Param("examId", new ParseUUIDPipe()) examId: string,
    @Param("planId", new ParseUUIDPipe()) planId: string,
    @Body() body: unknown,
  ) {
    requirePermission(req, "exam:control");
    const v = parse(input, body);
    return this.db.transaction(async (c) => {
      const exam = (
        await c.query(
          "SELECT status,marking_opened_at FROM examinations WHERE id=$1 FOR UPDATE",
          [examId],
        )
      ).rows[0];
      if (!exam) throw new NotFoundException();
      if (exam.status !== "DRAFT" || exam.marking_opened_at)
        throw new ConflictException(
          "Team plans can change only before the examination opens.",
        );
      const old = (
        await c.query("SELECT * FROM team_plans WHERE id=$1 FOR UPDATE", [
          planId,
        ])
      ).rows[0];
      if (old && old.examination_id !== examId) throw new NotFoundException();
      if ((old?.version ?? 0) !== v.version)
        throw new ConflictException(
          "Team plan changed. Refresh before editing.",
        );
      if (v.active) {
        const eligible = await c.query(
          "SELECT e.candidate_id FROM candidate_enrolments e JOIN candidates c ON c.id=e.candidate_id WHERE e.examination_id=$1 AND e.active AND c.active AND e.candidate_id=ANY($2::uuid[]) FOR SHARE OF e,c",
          [examId, v.members.map((m) => m.candidateId)],
        );
        if (eligible.rowCount !== v.members.length)
          throw new ConflictException(
            "Every planned candidate must be active and enrolled in this examination.",
          );
        const plans = (
          await c.query(
            "SELECT name,members FROM team_plans WHERE examination_id=$1 AND active AND id<>$2",
            [examId, planId],
          )
        ).rows;
        if (
          plans.some(
            (p) =>
              p.name.toLowerCase() === v.name.toLowerCase() ||
              p.members.some((m: any) =>
                v.members.some((n) => n.candidateId === m.candidateId),
              ),
          )
        )
          throw new ConflictException(
            "The team name or a candidate is already in an active team plan.",
          );
      }
      const saved = old
        ? (
            await c.query(
              "UPDATE team_plans SET name=$2,members=$3,active=$4,require_station_pairing=$5,version=version+1,updated_at=now() WHERE id=$1 RETURNING *",
              [
                planId,
                v.name,
                JSON.stringify(v.members),
                v.active,
                v.requireStationPairing ?? old.require_station_pairing,
              ],
            )
          ).rows[0]
        : (
            await c.query(
              "INSERT INTO team_plans(id,examination_id,name,members,active,version,created_by,require_station_pairing) VALUES($1,$2,$3,$4,$5,1,$6,$7) RETURNING *",
              [
                planId,
                examId,
                v.name,
                JSON.stringify(v.members),
                v.active,
                req.principal.id,
                v.requireStationPairing ?? true,
              ],
            )
          ).rows[0];
      await c.query(
        "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,'TEAM_PLAN_SAVED',$3,$4)",
        [
          randomUUID(),
          req.principal.id,
          planId,
          JSON.stringify({
            examinationId: examId,
            version: saved.version,
            name: v.name,
            active: v.active,
            members: v.members,
            requireStationPairing: saved.require_station_pairing,
          }),
        ],
      );
      return saved;
    });
  }
}
@Module({ imports: [IdentityModule], controllers: [TeamPlansController] })
export class TeamPlansModule {}
