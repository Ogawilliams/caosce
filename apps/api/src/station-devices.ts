import { browserPairingEnabled } from "./station-policy";
import {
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
  Res,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { Request, Response } from "express";
import { PoolClient } from "pg";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { Database } from "./db";
import {
  AuthRequest,
  IdentityModule,
  requirePermission,
  SessionGuard,
} from "./access";
import { parse } from "./people.schemas";
import { tokenHash } from "./security";
const issueInput = z
  .object({
    version: z.number().int().min(0),
    label: z.string().trim().min(3).max(120),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();
const claimInput = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{43}$/),
  })
  .strict();
const revokeInput = z
  .object({
    version: z.number().int().positive(),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();
export async function stationGate(
  c: PoolClient,
  req: Request,
  attempt: any,
  login = false,
) {
  const plan = attempt.team_plan_id
    ? (
        await c.query(
          "SELECT require_station_pairing FROM team_plans WHERE id=$1",
          [attempt.team_plan_id],
        )
      ).rows[0]
    : null;
  if (!browserPairingEnabled() || !plan?.require_station_pairing)
    return {
      required: false,
      allowed: true,
      targetPosition: null,
      devicePosition: null,
      device: null as any,
    };
  const stationPosition =
    (
      await c.query(
        "SELECT COALESCE((snapshot->>'actualPosition')::int,position) AS position FROM candidate_station_attempts WHERE attempt_id=$1 AND position=$2",
        [attempt.id, attempt.current_position],
      )
    ).rows[0]?.position ?? null;
  const target = ["FINISHED", "CANCELLED"].includes(attempt.phase)
    ? null
    : stationPosition;
  const raw = req.cookies?.caosce_station;
  const device =
    typeof raw === "string"
      ? (
          await c.query(
            "SELECT * FROM station_devices WHERE token_hash=$1 AND plan_id=$2 AND active AND expires_at>clock_timestamp() FOR SHARE",
            [tokenHash(raw), attempt.team_plan_id],
          )
        ).rows[0]
      : null;
  let allowed = !!device && (target === null || device.position === target);
  if (allowed && !login) {
    const bound = (
      await c.query(
        "SELECT 1 FROM candidate_sessions WHERE token_hash=$1 AND station_device_id=$2 AND station_device_version=$3",
        [
          tokenHash(req.cookies?.caosce_candidate ?? ""),
          device.id,
          device.version,
        ],
      )
    ).rowCount;
    allowed = !!bound;
  }
  return {
    required: true,
    allowed,
    targetPosition: target,
    devicePosition: device?.position ?? null,
    device,
  };
}
@Controller("api")
export class StationDevicesController {
  constructor(@Inject(Database) private db: Database) {}
  private async staffPlan(c: PoolClient, examId: string, planId: string) {
    const exam = (
      await c.query(
        "SELECT id,status FROM examinations WHERE id=$1 FOR UPDATE",
        [examId],
      )
    ).rows[0];
    const plan = (
      await c.query(
        "SELECT * FROM team_plans WHERE id=$1 AND examination_id=$2 FOR UPDATE",
        [planId, examId],
      )
    ).rows[0];
    if (!exam || !plan) throw new NotFoundException();
    if (
      !plan.active ||
      !plan.require_station_pairing ||
      !["DRAFT", "ACTIVE", "PAUSED"].includes(exam.status) ||
      (await c.query("SELECT 1 FROM team_runs WHERE plan_id=$1", [planId]))
        .rowCount
    )
      throw new ConflictException(
        "Pair or replace station browsers before the team starts, with station pairing enabled.",
      );
    return plan;
  }
  @Get("examinations/:examId/team-plans/:planId/station-devices")
  @UseGuards(SessionGuard)
  async list(
    @Req() req: AuthRequest,
    @Param("examId", new ParseUUIDPipe()) examId: string,
    @Param("planId", new ParseUUIDPipe()) planId: string,
  ) {
    requirePermission(req, "exam:control");
    if (
      !(
        await this.db.pool.query(
          "SELECT 1 FROM team_plans WHERE id=$1 AND examination_id=$2",
          [planId, examId],
        )
      ).rowCount
    )
      throw new NotFoundException();
    return {
      devices: (
        await this.db.pool.query(
          "SELECT id,position,label,version,active,paired_at,expires_at,token_hash IS NOT NULL AS paired,claim_expires_at FROM station_devices WHERE plan_id=$1 ORDER BY position",
          [planId],
        )
      ).rows,
    };
  }
  @Post(
    "examinations/:examId/team-plans/:planId/station-devices/:position/issue",
  )
  @UseGuards(SessionGuard)
  @HttpCode(200)
  async issue(
    @Req() req: AuthRequest,
    @Param("examId", new ParseUUIDPipe()) examId: string,
    @Param("planId", new ParseUUIDPipe()) planId: string,
    @Param("position", new ParseIntPipe()) position: number,
    @Body() body: unknown,
  ) {
    requirePermission(req, "exam:control");
    const v = parse(issueInput, body);
    if (position < 1 || position > 6)
      throw new ConflictException("Station must be 1 to 6.");
    return this.db.transaction(async (c) => {
      await this.staffPlan(c, examId, planId);
      const old = (
        await c.query(
          "SELECT * FROM station_devices WHERE plan_id=$1 AND position=$2 FOR UPDATE",
          [planId, position],
        )
      ).rows[0];
      if ((old?.version ?? 0) !== v.version)
        throw new ConflictException(
          "Station pairing changed. Refresh before issuing another code.",
        );
      const code = randomBytes(32).toString("base64url"),
        id = old?.id ?? randomUUID();
      const row = old
        ? (
            await c.query(
              "UPDATE station_devices SET label=$2,version=version+1,active=true,claim_hash=$3,claim_expires_at=clock_timestamp()+interval '15 minutes',token_hash=NULL,paired_at=NULL,expires_at=clock_timestamp()+interval '12 hours' WHERE id=$1 RETURNING version,claim_expires_at",
              [id, v.label, tokenHash(code)],
            )
          ).rows[0]
        : (
            await c.query(
              "INSERT INTO station_devices(id,plan_id,position,label,version,claim_hash,claim_expires_at,expires_at) VALUES($1,$2,$3,$4,1,$5,clock_timestamp()+interval '15 minutes',clock_timestamp()+interval '12 hours') RETURNING version,claim_expires_at",
              [id, planId, position, v.label, tokenHash(code)],
            )
          ).rows[0];
      await c.query(
        "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,'STATION_PAIRING_ISSUED',$3,$4)",
        [
          randomUUID(),
          req.principal.id,
          id,
          JSON.stringify({
            examId,
            planId,
            position,
            version: row.version,
            reason: v.reason,
          }),
        ],
      );
      return { code, version: row.version, expiresAt: row.claim_expires_at };
    });
  }
  @Post(
    "examinations/:examId/team-plans/:planId/station-devices/:position/replace",
  )
  @UseGuards(SessionGuard)
  @HttpCode(200)
  async replace(
    @Req() req: AuthRequest,
    @Param("examId", new ParseUUIDPipe()) examId: string,
    @Param("planId", new ParseUUIDPipe()) planId: string,
    @Param("position", new ParseIntPipe()) position: number,
    @Body() body: unknown,
  ) {
    requirePermission(req, "exam:control");
    const v = parse(
      z
        .object({
          version: z.number().int().positive(),
          label: z.string().trim().min(3).max(120),
          reason: z.string().trim().min(10).max(500),
          confirmed: z.literal(true),
        })
        .strict(),
      body,
    );
    return this.db.transaction(async (c) => {
      const exam = (
        await c.query(
          "SELECT id,status FROM examinations WHERE id=$1 FOR UPDATE",
          [examId],
        )
      ).rows[0];
      const plan = (
        await c.query(
          "SELECT id FROM team_plans WHERE id=$1 AND examination_id=$2 AND active AND require_station_pairing FOR UPDATE",
          [planId, examId],
        )
      ).rows[0];
      if (!exam || !plan) throw new NotFoundException();
      const run = (
        await c.query(
          "SELECT 1 FROM team_runs WHERE plan_id=$1 AND started_at+interval '1 hour'>clock_timestamp()",
          [planId],
        )
      ).rowCount;
      if (
        !["ACTIVE", "PAUSED"].includes(exam.status) ||
        !run ||
        (
          await c.query(
            "SELECT 1 FROM candidate_attempts WHERE team_plan_id=$1 AND phase='RUNNING' LIMIT 1",
            [planId],
          )
        ).rowCount === 0
      )
        throw new ConflictException(
          "Replacement requires an ongoing team within its original one-hour window.",
        );
      const code = randomBytes(32).toString("base64url");
      const row = (
        await c.query(
          "UPDATE station_devices SET label=$4,claim_hash=$5,claim_expires_at=LEAST(clock_timestamp()+interval '15 minutes',(SELECT started_at+interval '1 hour' FROM team_runs WHERE plan_id=$1)),token_hash=NULL,paired_at=NULL,active=true,live_replacement=true,version=version+1 WHERE plan_id=$1 AND position=$2 AND version=$3 RETURNING id,version,claim_expires_at",
          [planId, position, v.version, v.label, tokenHash(code)],
        )
      ).rows[0];
      if (!row)
        throw new ConflictException(
          "Station pairing changed. Refresh before replacing it.",
        );
      const removed = await c.query(
        "DELETE FROM candidate_sessions WHERE station_device_id=$1",
        [row.id],
      );
      await c.query(
        "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,'STATION_LIVE_REPLACEMENT_ISSUED',$3,$4)",
        [
          randomUUID(),
          req.principal.id,
          row.id,
          JSON.stringify({
            examId,
            planId,
            position,
            version: row.version,
            reason: v.reason,
            revokedSessions: removed.rowCount,
          }),
        ],
      );
      return { code, version: row.version, expiresAt: row.claim_expires_at };
    });
  }
  @Post(
    "examinations/:examId/team-plans/:planId/station-devices/:position/revoke",
  )
  @UseGuards(SessionGuard)
  @HttpCode(200)
  async revoke(
    @Req() req: AuthRequest,
    @Param("examId", new ParseUUIDPipe()) examId: string,
    @Param("planId", new ParseUUIDPipe()) planId: string,
    @Param("position", new ParseIntPipe()) position: number,
    @Body() body: unknown,
  ) {
    requirePermission(req, "exam:control");
    const v = parse(revokeInput, body);
    return this.db.transaction(async (c) => {
      await this.staffPlan(c, examId, planId);
      const row = (
        await c.query(
          "UPDATE station_devices SET active=false,token_hash=NULL,claim_hash=NULL,claim_expires_at=NULL,version=version+1 WHERE plan_id=$1 AND position=$2 AND version=$3 RETURNING id,version",
          [planId, position, v.version],
        )
      ).rows[0];
      if (!row)
        throw new ConflictException("Station pairing changed. Refresh.");
      await c.query(
        "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,'STATION_PAIRING_REVOKED',$3,$4)",
        [
          randomUUID(),
          req.principal.id,
          row.id,
          JSON.stringify({
            planId,
            position,
            version: row.version,
            reason: v.reason,
          }),
        ],
      );
      return { version: row.version };
    });
  }
  @Post("candidate/station-device/claim") @HttpCode(200) async claim(
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const v = parse(claimInput, body);
    const result = await this.db.transaction(async (c) => {
      const exam = (
        await c.query(
          "SELECT e.id,e.title FROM examinations e JOIN team_plans p ON p.examination_id=e.id JOIN station_devices d ON d.plan_id=p.id WHERE d.claim_hash=$1 AND d.active AND d.claim_expires_at>clock_timestamp() AND p.active AND p.require_station_pairing AND e.status IN ('DRAFT','ACTIVE','PAUSED') FOR UPDATE OF e",
          [tokenHash(v.code)],
        )
      ).rows[0];
      if (!exam)
        throw new UnauthorizedException(
          "Pairing code is invalid, expired or already used. Ask the administrator.",
        );
      const d = (
        await c.query(
          "SELECT * FROM station_devices WHERE claim_hash=$1 AND active AND claim_expires_at>clock_timestamp() FOR UPDATE",
          [tokenHash(v.code)],
        )
      ).rows[0];
      if (!d)
        throw new UnauthorizedException(
          "Pairing code is invalid, expired or already used. Ask the administrator.",
        );
      if (
        (await c.query("SELECT 1 FROM team_runs WHERE plan_id=$1", [d.plan_id]))
          .rowCount &&
        (!d.live_replacement ||
          !(
            await c.query(
              "SELECT 1 FROM team_runs WHERE plan_id=$1 AND started_at+interval '1 hour'>clock_timestamp()",
              [d.plan_id],
            )
          ).rowCount)
      )
        throw new ConflictException(
          "This team has already started. Station replacement requires invigilator assistance.",
        );
      const token = randomBytes(32).toString("base64url");
      const paired = (
        await c.query(
          "UPDATE station_devices SET claim_hash=NULL,claim_expires_at=NULL,live_replacement=false,token_hash=$2,paired_at=clock_timestamp(),expires_at=clock_timestamp()+interval '12 hours',version=version+1 WHERE id=$1 RETURNING expires_at",
          [d.id, tokenHash(token)],
        )
      ).rows[0];
      await c.query(
        "INSERT INTO audit_events(id,action,entity_id,details) VALUES($1,'STATION_BROWSER_PAIRED',$2,$3)",
        [
          randomUUID(),
          d.id,
          JSON.stringify({ planId: d.plan_id, position: d.position }),
        ],
      );
      return {
        token,
        expiresAt: paired.expires_at,
        examId: exam.id,
        position: d.position,
        label: d.label,
      };
    });
    res.cookie("caosce_station", result.token, {
      httpOnly: true,
      secure: process.env.COOKIE_SECURE === "true",
      sameSite: "strict",
      path: "/api/candidate",
      expires: result.expiresAt,
    });
    return {
      paired: true,
      examId: result.examId,
      position: result.position,
      label: result.label,
    };
  }
  @Get("candidate/station-device") async status(@Req() req: Request) {
    const raw = req.cookies?.caosce_station;
    if (typeof raw !== "string") return { paired: false };
    const d = (
      await this.db.pool.query(
        "SELECT d.position,d.label,p.examination_id FROM station_devices d JOIN team_plans p ON p.id=d.plan_id WHERE d.token_hash=$1 AND d.active AND d.expires_at>clock_timestamp() AND p.active",
        [tokenHash(raw)],
      )
    ).rows[0];
    return d
      ? {
          paired: true,
          position: d.position,
          label: d.label,
          examId: d.examination_id,
        }
      : { paired: false };
  }
}
@Module({ imports: [IdentityModule], controllers: [StationDevicesController] })
export class StationDevicesModule {}
