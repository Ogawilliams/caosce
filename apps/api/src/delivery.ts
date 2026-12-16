import { browserPairingEnabled } from "./station-policy";
import { stationGate } from "./station-devices";
import {
  attemptCircuitBlockers,
  circuitBlockers,
  STATION_SECONDS,
} from "./circuit";
import { movementProjection } from "./station-movement";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  Module,
  NotFoundException,
  Param,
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
import { Database } from "./db";
import {
  AuthRequest,
  IdentityModule,
  requirePermission,
  SessionGuard,
} from "./access";
import { parse } from "./people.schemas";
import {
  admissionInput,
  candidateActionInput,
  candidateControlInput,
  candidateLoginInput,
  deliveryLimits,
  revokeAdmissionInput,
} from "./delivery.schemas";
import { calculateMcq, publicMcq } from "./mcq";
import { hashPassword, tokenHash, verifyPassword } from "./security";

@Controller("api")
export class DeliveryController {
  private dummyHash = hashPassword(randomBytes(32).toString("hex"));
  private limits = deliveryLimits();
  constructor(@Inject(Database) private db: Database) {}
  private sweepTimer?: ReturnType<typeof setInterval>;
  private sweeping: Promise<void> | null = null;
  onModuleInit() {
    this.sweepTimer = setInterval(() => {
      if (!this.sweeping)
        this.sweeping = this.sweepExpired().finally(() => {
          this.sweeping = null;
        });
    }, 1000);
  }
  async onModuleDestroy() {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    await this.sweeping;
  }
  private async sweepExpired() {
    try {
      await this.db.transaction(async (c) => {
        const due = (
          await c.query(
            "SELECT a.* FROM candidate_attempts a WHERE a.phase='RUNNING' AND a.deadline<=clock_timestamp() AND (SELECT count(*) FROM candidate_station_attempts s WHERE s.attempt_id=a.id)=6 AND NOT EXISTS(SELECT 1 FROM candidate_station_attempts s WHERE s.attempt_id=a.id AND (s.position NOT BETWEEN 1 AND 6 OR (s.snapshot->>'durationSeconds')::int<>600 OR s.snapshot->>'stationType'<>CASE WHEN COALESCE((s.snapshot->>'actualPosition')::int,s.position)%2=1 THEN 'ASSESSED' ELSE 'QUESTION' END OR (COALESCE((s.snapshot->>'actualPosition')::int,s.position)%2=0 AND s.snapshot->'mcq' IS NULL))) ORDER BY a.deadline LIMIT 100 FOR UPDATE OF a SKIP LOCKED",
          )
        ).rows;
        for (const attempt of due) {
          const snapshots = (
            await c.query(
              "SELECT position,snapshot FROM candidate_station_attempts WHERE attempt_id=$1 ORDER BY position",
              [attempt.id],
            )
          ).rows;
          if (attemptCircuitBlockers(snapshots).length) continue;
          await this.expire(c, attempt, await this.now(c));
        }
      });
    } catch (e) {
      /* Failed transactions roll back; retry on the next tick. */ if (
        process.env.NODE_ENV !== "test"
      )
        console.error("CAOSCE deadline sweep failed; retrying.");
    }
  }
  private async audit(
    c: PoolClient,
    actor: string | null,
    action: string,
    entity: string,
    details: object,
  ) {
    await c.query(
      "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,$3,$4,$5)",
      [randomUUID(), actor, action, entity, details],
    );
  }
  private async staff(c: PoolClient, req: AuthRequest) {
    requirePermission(req, "exam:control");
    const { rowCount } = await c.query(
      "SELECT u.id FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.id=$1 AND s.token_hash=$2 AND s.expires_at>clock_timestamp() AND u.active AND u.role IN ('SUPER_ADMIN','EXAM_ADMIN') FOR SHARE OF u,s",
      [req.principal.id, tokenHash(req.cookies.caosce_session)],
    );
    if (!rowCount) throw new UnauthorizedException();
  }
  private async examination(c: PoolClient, id: string, exclusive = false) {
    const {
      rows: [exam],
    } = await c.query(
      `SELECT * FROM examinations WHERE id=$1 FOR ${exclusive ? "UPDATE" : "SHARE"}`,
      [id],
    );
    if (!exam) throw new NotFoundException("Examination not found.");
    if (exam.marking_opened_at && ["ACTIVE", "PAUSED"].includes(exam.status)) {
      const stations = (
        await c.query(
          "SELECT position,station_type,duration_seconds,mcq FROM stations WHERE examination_id=$1 AND active",
          [id],
        )
      ).rows;
      const blockers = circuitBlockers(stations);
      if (blockers.length)
        throw new ConflictException(
          `This examination requires six-station protocol review. ${blockers.join(" ")}`,
        );
    }
    return exam;
  }
  private open(exam: any) {
    if (!exam.marking_opened_at || !["ACTIVE", "PAUSED"].includes(exam.status))
      throw new ConflictException(
        "Open examiner marking to freeze setup before candidate delivery. Closed examinations cannot admit or run candidates.",
      );
  }
  private async candidate(c: PoolClient, req: Request) {
    const raw = req.cookies?.caosce_candidate;
    if (typeof raw !== "string")
      throw new UnauthorizedException(
        "Sign in using your private candidate access code.",
      );
    const token = tokenHash(raw);
    const {
      rows: [scope],
    } = await c.query(
      "SELECT examination_id,candidate_id FROM candidate_sessions WHERE token_hash=$1 AND expires_at>clock_timestamp()",
      [token],
    );
    if (!scope)
      throw new UnauthorizedException(
        "Candidate session expired or replaced. Sign in again.",
      );
    const exam = await this.examination(c, scope.examination_id);
    this.open(exam);
    const {
      rows: [access],
    } = await c.query(
      `SELECT a.*,ce.examination_number,ca.full_name,ca.matric_number FROM candidate_admissions a JOIN candidate_enrolments ce ON ce.examination_id=a.examination_id AND ce.candidate_id=a.candidate_id JOIN candidates ca ON ca.id=a.candidate_id WHERE a.examination_id=$1 AND a.candidate_id=$2 AND a.active AND a.expires_at>clock_timestamp() AND ce.active AND ca.active FOR SHARE OF a,ce,ca`,
      [scope.examination_id, scope.candidate_id],
    );
    const { rowCount } = await c.query(
      "SELECT token_hash FROM candidate_sessions WHERE token_hash=$1 AND expires_at>clock_timestamp() FOR SHARE",
      [token],
    );
    if (!access || !rowCount)
      throw new UnauthorizedException(
        "Candidate access expired, was replaced or was revoked. Ask the invigilator.",
      );
    return { exam, access };
  }
  private async now(c: PoolClient): Promise<Date> {
    return (await c.query("SELECT clock_timestamp() AS now")).rows[0].now;
  }
  private async attempt(c: PoolClient, exam: string, candidate: string) {
    const {
      rows: [attempt],
    } = await c.query(
      "SELECT * FROM candidate_attempts WHERE examination_id=$1 AND candidate_id=$2 FOR UPDATE",
      [exam, candidate],
    );
    if (!attempt)
      throw new NotFoundException("Candidate attempt has not been created.");
    const snapshots = (
      await c.query(
        "SELECT position,snapshot FROM candidate_station_attempts WHERE attempt_id=$1 ORDER BY position",
        [attempt.id],
      )
    ).rows;
    const blockers = attemptCircuitBlockers(snapshots);
    if (blockers.length)
      throw new ConflictException(
        `This saved attempt does not match the six-station CAOSCE protocol. Ask the administrator to review it. ${blockers.join(" ")}`,
      );
    return attempt;
  }
  private async update(
    c: PoolClient,
    attempt: any,
    phase: string,
    position: number,
    deadline: Date | null,
    remaining: number,
  ) {
    const {
      rows: [updated],
    } = await c.query(
      "UPDATE candidate_attempts SET phase=$2,current_position=$3,deadline=$4,remaining_ms=$5,version=version+1 WHERE id=$1 RETURNING *",
      [attempt.id, phase, position, deadline, remaining],
    );
    return updated;
  }
  private async finish(
    c: PoolClient,
    attempt: any,
    outcome: "COMPLETED" | "TIMEOUT",
    now: Date,
    actor: string | null,
  ) {
    await c.query(
      "UPDATE candidate_station_attempts SET finished_at=$3,outcome=$4 WHERE attempt_id=$1 AND position=$2 AND finished_at IS NULL",
      [
        attempt.id,
        attempt.current_position,
        outcome === "TIMEOUT" ? attempt.deadline : now,
        outcome,
      ],
    );
    const {
      rows: [finished],
    } = await c.query(
      "SELECT snapshot,response FROM candidate_station_attempts WHERE attempt_id=$1 AND position=$2",
      [attempt.id, attempt.current_position],
    );
    if (finished?.snapshot.mcq) {
      const result = calculateMcq(finished.snapshot.mcq, finished.response);
      await this.audit(c, actor, "QUESTION_AUTO_SCORED", attempt.id, {
        examinationId: attempt.examination_id,
        position: attempt.current_position,
        ...result,
      });
      await c.query(
        "INSERT INTO question_auto_scores(attempt_id,position,score,maximum_score,algorithm) VALUES($1,$2,$3,$4,$5)",
        [
          attempt.id,
          attempt.current_position,
          result.score,
          result.maximumScore,
          result.algorithm,
        ],
      );
    }
    const next = attempt.current_position + 1;
    const { rowCount } = await c.query(
      "SELECT 1 FROM candidate_station_attempts WHERE attempt_id=$1 AND position=$2",
      [attempt.id, next],
    );
    const updated = await this.update(
      c,
      attempt,
      rowCount ? "RUNNING" : "FINISHED",
      next,
      rowCount
        ? new Date(
            new Date(attempt.deadline).getTime() + STATION_SECONDS * 1000,
          )
        : null,
      0,
    );
    await this.audit(c, actor, `CANDIDATE_STATION_${outcome}`, attempt.id, {
      candidateId: attempt.candidate_id,
      examinationId: attempt.examination_id,
      position: attempt.current_position,
      version: updated.version,
      deadline: attempt.deadline,
      materializedAt: now.toISOString(),
    });
    return updated;
  }
  private async expire(c: PoolClient, attempt: any, now: Date) {
    let updated = attempt,
      expired = false;
    // Absolute boundaries keep a disconnect or delayed poll from adding time.
    for (
      let n = 0;
      n < 6 &&
      updated.phase === "RUNNING" &&
      new Date(updated.deadline).getTime() <= now.getTime();
      n++
    ) {
      updated = await this.finish(c, updated, "TIMEOUT", now, null);
      expired = true;
    }
    return { attempt: updated, expired };
  }
  private async view(
    c: PoolClient,
    exam: any,
    access: any,
    attempt: any,
    now: Date,
  ) {
    const {
      rows: [station],
    } = await c.query(
      "SELECT snapshot,response FROM candidate_station_attempts WHERE attempt_id=$1 AND position=$2",
      [attempt.id, attempt.current_position],
    );
    const {
      rows: [progress],
    } = await c.query(
      "SELECT count(*)::int AS total,count(*) FILTER(WHERE finished_at IS NOT NULL)::int AS completed FROM candidate_station_attempts WHERE attempt_id=$1",
      [attempt.id],
    );
    let currentStation = station?.snapshot ?? null;
    const route = (
      await c.query(
        "SELECT position,snapshot FROM candidate_station_attempts WHERE attempt_id=$1 ORDER BY position",
        [attempt.id],
      )
    ).rows;
    if (currentStation?.mcq) {
      currentStation = {
        ...currentStation,
        mcq:
          attempt.phase === "READY" ? undefined : publicMcq(currentStation.mcq),
      };
    }
    if (currentStation && attempt.phase === "READY") {
      const { candidateInstructions, ...summary } = currentStation;
      currentStation = summary;
    }
    return {
      attemptId: attempt.id,
      examination: {
        id: exam.id,
        title: exam.title,
        navigationPolicy: exam.navigation_policy,
      },
      candidate: {
        fullName: attempt.candidate_snapshot.fullName,
        examinationNumber: attempt.candidate_snapshot.examinationNumber,
      },
      teamPlanId: attempt.team_plan_id ?? null,
      movement: movementProjection(route, attempt.current_position),
      phase: attempt.phase,
      version: attempt.version,
      serverNow: now.toISOString(),
      deadline: attempt.deadline,
      remainingMs:
        attempt.phase === "RUNNING"
          ? Math.max(0, new Date(attempt.deadline).getTime() - now.getTime())
          : Number(attempt.remaining_ms),
      currentStation,
      response: station?.response ?? "",
      progress,
      accessExpiresAt: access.expires_at,
    };
  }
  private async receipt(
    c: PoolClient,
    actor: string,
    operation: string,
    hash: string,
  ) {
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      `candidate-operation:${actor}:${operation}`,
    ]);
    const {
      rows: [receipt],
    } = await c.query(
      "SELECT * FROM candidate_operations WHERE actor_key=$1 AND operation_id=$2",
      [actor, operation],
    );
    if (receipt && receipt.request_hash !== hash)
      throw new ConflictException(
        "This operation identifier was already used for a different request.",
      );
    return receipt?.response;
  }
  private async record(
    c: PoolClient,
    actor: string,
    operation: string,
    hash: string,
    response: object,
  ) {
    await c.query(
      "INSERT INTO candidate_operations(actor_key,operation_id,request_hash,response) VALUES($1,$2,$3,$4)",
      [actor, operation, hash, response],
    );
  }
  @Get("examinations/:id/delivery")
  @UseGuards(SessionGuard)
  async overview(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.db.transaction(async (c) => {
      await this.staff(c, req);
      const exam = await this.examination(c, id);
      const attempts = (
        await c.query(
          "SELECT * FROM candidate_attempts WHERE examination_id=$1 ORDER BY id FOR UPDATE",
          [id],
        )
      ).rows;
      for (const attempt of attempts)
        await this.expire(c, attempt, await this.now(c));
      const rows = (
        await c.query(
          `SELECT ce.candidate_id,c.full_name,ce.examination_number,a.active AS admitted,a.version AS admission_version,a.expires_at,a.device_reference,a.device_policy,t.id AS attempt_id,t.phase,t.version AS attempt_version,t.deadline,t.remaining_ms,t.current_position FROM candidate_enrolments ce JOIN candidates c ON c.id=ce.candidate_id LEFT JOIN candidate_admissions a ON a.examination_id=ce.examination_id AND a.candidate_id=ce.candidate_id LEFT JOIN candidate_attempts t ON t.examination_id=ce.examination_id AND t.candidate_id=ce.candidate_id WHERE ce.examination_id=$1 AND ce.active ORDER BY ce.examination_number`,
          [id],
        )
      ).rows;
      return {
        examination: {
          id: exam.id,
          title: exam.title,
          status: exam.status,
          devicePolicy: exam.device_policy,
        },
        candidates: rows,
        limits: this.limits,
        serverNow: (await this.now(c)).toISOString(),
      };
    });
  }
  @Post("examinations/:id/candidates/:candidateId/admission")
  @UseGuards(SessionGuard)
  @HttpCode(200)
  async admit(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("candidateId", new ParseUUIDPipe()) candidateId: string,
    @Body() body: unknown,
  ) {
    const v = parse(admissionInput, body);
    return this.db.transaction(async (c) => {
      await this.staff(c, req);
      const exam = await this.examination(c, id, true);
      this.open(exam);
      if (v.devicePolicy !== exam.device_policy)
        throw new ConflictException(
          "Confirm the examination's current device policy.",
        );
      const {
        rows: [roster],
      } = await c.query(
        "SELECT ce.examination_number FROM candidate_enrolments ce JOIN candidates ca ON ca.id=ce.candidate_id WHERE ce.examination_id=$1 AND ce.candidate_id=$2 AND ce.active AND ca.active FOR SHARE OF ce,ca",
        [id, candidateId],
      );
      if (!roster)
        throw new NotFoundException("Active assigned candidate not found.");
      const {
        rows: [attempt],
      } = await c.query(
        "SELECT phase FROM candidate_attempts WHERE examination_id=$1 AND candidate_id=$2",
        [id, candidateId],
      );
      if (attempt && ["FINISHED", "CANCELLED"].includes(attempt.phase))
        throw new ConflictException(
          "A completed or cancelled attempt cannot be reopened by issuing a code.",
        );
      const {
        rows: [existing],
      } = await c.query(
        "SELECT version FROM candidate_admissions WHERE examination_id=$1 AND candidate_id=$2 FOR UPDATE",
        [id, candidateId],
      );
      if ((existing?.version ?? 0) !== v.version)
        throw new ConflictException(
          "Admission changed. Refresh before issuing another code.",
        );
      const code = randomBytes(24).toString("base64url");
      const {
        rows: [admission],
      } = await c.query(
        `INSERT INTO candidate_admissions(examination_id,candidate_id,code_hash,expires_at,verified_by,device_reference,device_policy,reason) VALUES($1,$2,$3,clock_timestamp()+$4*interval '1 hour',$5,$6,$7,$8) ON CONFLICT(examination_id,candidate_id) DO UPDATE SET code_hash=excluded.code_hash,active=true,version=candidate_admissions.version+1,expires_at=excluded.expires_at,verified_by=excluded.verified_by,device_reference=excluded.device_reference,device_policy=excluded.device_policy,reason=excluded.reason,issued_at=clock_timestamp() RETURNING version,expires_at`,
        [
          id,
          candidateId,
          await hashPassword(code),
          this.limits.hours,
          req.principal.id,
          v.deviceReference,
          v.devicePolicy,
          v.reason,
        ],
      );
      await c.query(
        "DELETE FROM candidate_sessions WHERE examination_id=$1 AND candidate_id=$2",
        [id, candidateId],
      );
      await c.query("DELETE FROM login_attempts WHERE key=$1", [
        `candidate:${tokenHash(`${id}:${roster.examination_number}`)}`,
      ]);
      await this.audit(c, req.principal.id, "CANDIDATE_ADMITTED", candidateId, {
        examinationId: id,
        version: admission.version,
        devicePolicy: v.devicePolicy,
        deviceReference: v.deviceReference,
        reason: v.reason,
        identityVerified: true,
      });
      return {
        accessCode: code,
        ...admission,
        candidateUrl: `/candidate?exam=${id}`,
        devicePolicy: exam.device_policy,
      };
    });
  }
  @Post("examinations/:id/candidates/:candidateId/admission/revoke")
  @UseGuards(SessionGuard)
  @HttpCode(200)
  async revoke(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("candidateId", new ParseUUIDPipe()) candidateId: string,
    @Body() body: unknown,
  ) {
    const v = parse(revokeAdmissionInput, body);
    return this.db.transaction(async (c) => {
      await this.staff(c, req);
      await this.examination(c, id, true);
      const {
        rows: [admission],
      } = await c.query(
        "UPDATE candidate_admissions SET active=false,version=version+1 WHERE examination_id=$1 AND candidate_id=$2 AND version=$3 RETURNING version",
        [id, candidateId, v.version],
      );
      if (!admission)
        throw new ConflictException(
          "Admission changed or does not exist. Refresh first.",
        );
      await c.query(
        "DELETE FROM candidate_sessions WHERE examination_id=$1 AND candidate_id=$2",
        [id, candidateId],
      );
      await this.audit(
        c,
        req.principal.id,
        "CANDIDATE_ACCESS_REVOKED",
        candidateId,
        { examinationId: id, reason: v.reason, version: admission.version },
      );
      return admission;
    });
  }
  @Get("candidate/access-policy")
  accessPolicy() {
    return { browserPairingRequired: browserPairingEnabled() };
  }
  @Post("candidate/login")
  @HttpCode(200)
  async login(
    @Req() req: Request,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const v = parse(candidateLoginInput, body);
    const outcome = await this.db.transaction<{
      denied?: boolean;
      full?: boolean;
      token?: string;
      expiresAt?: Date;
      recoveryKey?: string;
    }>(async (c) => {
      const matricMode = "matricNumber" in v;
      const paired =
        matricMode && browserPairingEnabled()
          ? (
              await c.query(
                "SELECT d.*,p.examination_id FROM station_devices d JOIN team_plans p ON p.id=d.plan_id WHERE d.token_hash=$1 AND d.active AND d.expires_at>clock_timestamp() AND p.active FOR SHARE OF d,p",
                [
                  tokenHash(
                    typeof req.cookies?.caosce_station === "string"
                      ? req.cookies.caosce_station
                      : "",
                  ),
                ],
              )
            ).rows[0]
          : null;
      if (matricMode && browserPairingEnabled() && !paired)
        throw new ForbiddenException(
          "Ask the invigilator to pair this station laptop before signing in.",
        );
      let examinationId: string;
      if (matricMode && !browserPairingEnabled()) {
        const choices = (
          await c.query(
            `SELECT DISTINCT e.id FROM examinations e JOIN candidate_enrolments ce ON ce.examination_id=e.id JOIN candidates ca ON ca.id=ce.candidate_id JOIN candidate_admissions a ON a.examination_id=e.id AND a.candidate_id=ca.id WHERE ca.matric_number=$1 AND ca.active AND ce.active AND a.active AND a.expires_at>clock_timestamp() AND e.marking_opened_at IS NOT NULL AND e.status IN ('ACTIVE','PAUSED') AND NOT EXISTS(SELECT 1 FROM candidate_attempts done WHERE done.examination_id=e.id AND done.candidate_id=ca.id AND done.phase IN ('FINISHED','CANCELLED'))`,
            [v.matricNumber],
          )
        ).rows;
        if (choices.length !== 1)
          throw new UnauthorizedException(
            "No single active examination is available. Ask the administrator to check your admission.",
          );
        examinationId = choices[0].id;
      } else
        examinationId = matricMode ? paired.examination_id : v.examinationId;
      const identifier = matricMode ? v.matricNumber : v.examinationNumber;
      const {
        rows: [exam],
      } = await c.query("SELECT * FROM examinations WHERE id=$1 FOR UPDATE", [
        examinationId,
      ]);
      const key = `candidate:${tokenHash(`${examinationId}:${matricMode ? "matric:" : ""}${identifier}`)}`;
      await c.query(
        "INSERT INTO login_attempts(key) VALUES($1) ON CONFLICT DO NOTHING",
        [key],
      );
      const {
        rows: [throttle],
      } = await c.query(
        "SELECT *,window_start>clock_timestamp()-interval '15 minutes' AS recent FROM login_attempts WHERE key=$1 FOR UPDATE",
        [key],
      );
      if (throttle.recent && throttle.failures >= 5) return { denied: true };
      const {
        rows: [access],
      } = await c.query(
        `SELECT a.*,ce.examination_number,ca.full_name,ca.matric_number, a.active AND a.expires_at>clock_timestamp() AND ce.active AND ca.active AS eligible FROM candidate_admissions a JOIN candidate_enrolments ce ON ce.examination_id=a.examination_id AND ce.candidate_id=a.candidate_id JOIN candidates ca ON ca.id=a.candidate_id WHERE a.examination_id=$1 AND ${matricMode ? "ca.matric_number" : "ce.examination_number"}=$2 FOR UPDATE OF a`,
        [examinationId, identifier],
      );
      const valid = matricMode
        ? !!access
        : await verifyPassword(
            v.accessCode,
            access?.code_hash ?? (await this.dummyHash),
          );
      if (matricMode && access && browserPairingEnabled()) {
        const member = (
          await c.query(
            "SELECT members FROM team_plans WHERE id=$1 AND active",
            [paired.plan_id],
          )
        ).rows[0];
        if (
          !member?.members.some(
            (m: any) => m.candidateId === access.candidate_id,
          )
        )
          return { denied: true };
      }
      if (
        !valid ||
        !access?.eligible ||
        !exam?.marking_opened_at ||
        !["ACTIVE", "PAUSED"].includes(exam.status)
      ) {
        await c.query(
          "UPDATE login_attempts SET failures=$2,window_start=CASE WHEN $3 THEN window_start ELSE clock_timestamp() END WHERE key=$1",
          [key, throttle.recent ? throttle.failures + 1 : 1, throttle.recent],
        );
        return { denied: true };
      }
      await c.query(
        "DELETE FROM candidate_sessions WHERE examination_id=$1 AND (candidate_id=$2 OR expires_at<=clock_timestamp())",
        [exam.id, access.candidate_id],
      );
      const count = (
        await c.query(
          `SELECT count(*)::int AS total FROM candidate_sessions s JOIN candidate_admissions a ON a.examination_id=s.examination_id AND a.candidate_id=s.candidate_id JOIN candidate_enrolments ce ON ce.examination_id=s.examination_id AND ce.candidate_id=s.candidate_id JOIN candidates ca ON ca.id=s.candidate_id WHERE s.examination_id=$1 AND s.expires_at>clock_timestamp() AND a.active AND a.expires_at>clock_timestamp() AND ce.active AND ca.active`,
          [exam.id],
        )
      ).rows[0].total;
      if (count >= this.limits.sessions) return { full: true };
      await c.query("DELETE FROM login_attempts WHERE key=$1", [key]);
      let attempt = (
        await c.query(
          "SELECT * FROM candidate_attempts WHERE examination_id=$1 AND candidate_id=$2",
          [exam.id, access.candidate_id],
        )
      ).rows[0];
      if (!attempt) {
        const plans = (
          await c.query(
            "SELECT id,members FROM team_plans WHERE examination_id=$1 AND active AND members @> $2::jsonb",
            [exam.id, JSON.stringify([{ candidateId: access.candidate_id }])],
          )
        ).rows;
        if (plans.length > 1)
          throw new ConflictException(
            "Candidate belongs to conflicting team plans.",
          );
        const planned = plans[0],
          startPosition =
            planned?.members.find(
              (m: any) => m.candidateId === access.candidate_id,
            )?.startPosition ?? 1;
        const stations = (
          await c.query(
            "SELECT * FROM stations WHERE examination_id=$1 AND active ORDER BY position,id",
            [exam.id],
          )
        ).rows;
        const blockers = circuitBlockers(stations);
        if (blockers.length) throw new ConflictException(blockers.join(" "));
        if (!stations.length)
          throw new ConflictException("No active stations are available.");
        attempt = (
          await c.query(
            "INSERT INTO candidate_attempts(id,examination_id,candidate_id,candidate_snapshot,team_plan_id) VALUES($1,$2,$3,$4,$5) RETURNING *",
            [
              randomUUID(),
              exam.id,
              access.candidate_id,
              {
                fullName: access.full_name,
                matricNumber: access.matric_number,
                examinationNumber: access.examination_number,
              },
              planned?.id ?? null,
            ],
          )
        ).rows[0];
        for (let i = 0; i < stations.length; i++) {
          const s = stations[(startPosition - 1 + i) % 6];
          await c.query(
            "INSERT INTO candidate_station_attempts(attempt_id,position,station_id,station_version,snapshot,examination_id) VALUES($1,$2,$3,$4,$5,$6)",
            [
              attempt.id,
              i + 1,
              s.id,
              s.version,
              {
                actualPosition: s.position,
                code: s.code,
                name: s.name,
                durationSeconds: s.duration_seconds,
                stationType: s.station_type,
                responseMode:
                  s.station_type === "QUESTION"
                    ? s.mcq
                      ? "MCQ"
                      : "TEXT"
                    : "NONE",
                ...(s.mcq ? { mcq: s.mcq } : {}),
                candidateInstructions: s.candidate_instructions,
              },
              exam.id,
            ],
          );
        }
        await this.audit(c, null, "CANDIDATE_ATTEMPT_CREATED", attempt.id, {
          examinationId: exam.id,
          candidateId: access.candidate_id,
          stationCount: stations.length,
        });
      }
      if (attempt.phase === "CANCELLED") return { denied: true };
      attempt = (await this.expire(c, attempt, await this.now(c))).attempt;
      const stationAccess = await stationGate(c, req, attempt, true);
      if (
        !stationAccess.allowed ||
        (matricMode &&
          browserPairingEnabled() &&
          (!stationAccess.required || stationAccess.device?.id !== paired.id))
      )
        throw new ForbiddenException(
          `Use the correctly paired Station ${stationAccess.targetPosition ?? "browser"} for this candidate. Ask the invigilator.`,
        );
      const token = randomBytes(32).toString("hex");
      const {
        rows: [session],
      } = await c.query(
        "INSERT INTO candidate_sessions(token_hash,examination_id,candidate_id,expires_at,station_device_id,station_device_version) VALUES($1,$2,$3,LEAST($4,clock_timestamp()+interval '8 hours'),$5,$6) RETURNING expires_at",
        [
          tokenHash(token),
          exam.id,
          access.candidate_id,
          access.expires_at,
          stationAccess.device?.id ?? null,
          stationAccess.device?.version ?? null,
        ],
      );
      await this.audit(c, null, "CANDIDATE_LOGIN", attempt.id, {
        examinationId: exam.id,
        candidateId: access.candidate_id,
      });
      return {
        token,
        expiresAt: session.expires_at,
        ...(matricMode
          ? {
              recoveryKey: tokenHash(
                `candidate-vault:${access.candidate_id}:${access.code_hash}`,
              ),
            }
          : {}),
      };
    });
    if (outcome.full)
      throw new ConflictException(
        "Candidate session capacity reached. Ask the invigilator.",
      );
    if (!outcome.token)
      throw new UnauthorizedException(
        "Candidate sign-in failed or is temporarily locked. Check your details with the invigilator.",
      );
    res.cookie("caosce_candidate", outcome.token, {
      httpOnly: true,
      secure: process.env.COOKIE_SECURE === "true",
      sameSite: "strict",
      path: "/api/candidate",
      expires: outcome.expiresAt,
    });
    return {
      ok: true,
      ...(outcome.recoveryKey ? { recoveryKey: outcome.recoveryKey } : {}),
    };
  }
  @Post("candidate/logout")
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (typeof req.cookies?.caosce_candidate === "string")
      await this.db.pool.query(
        "DELETE FROM candidate_sessions WHERE token_hash=$1",
        [tokenHash(req.cookies.caosce_candidate)],
      );
    res.clearCookie("caosce_candidate", { path: "/api/candidate" });
    return { ok: true };
  }
  @Get("candidate/attempt")
  async current(@Req() req: Request) {
    return this.db.transaction(async (c) => {
      const { exam, access } = await this.candidate(c, req);
      const locked = await this.attempt(c, exam.id, access.candidate_id);
      const now = await this.now(c);
      const { attempt } = await this.expire(c, locked, now);
      const gate = await stationGate(c, req, attempt);
      const view = await this.view(c, exam, access, attempt, now);
      return {
        ...view,
        stationAccess: {
          required: gate.required,
          allowed: gate.allowed,
          targetPosition: gate.targetPosition,
          devicePosition: gate.devicePosition,
        },
        ...(!gate.allowed ? { currentStation: null, response: "" } : {}),
      };
    });
  }
  @Post("candidate/attempt/action")
  @HttpCode(200)
  async action(@Req() req: Request, @Body() body: unknown) {
    const v = parse(candidateActionInput, body);
    const result = await this.db.transaction(async (c) => {
      const { exam, access } = await this.candidate(c, req);
      const actor = `${exam.id}:${access.candidate_id}`;
      const hash = tokenHash(JSON.stringify(v));
      const pairedMode = (
        await c.query(
          "SELECT p.require_station_pairing FROM candidate_attempts a JOIN team_plans p ON p.id=a.team_plan_id WHERE a.examination_id=$1 AND a.candidate_id=$2",
          [exam.id, access.candidate_id],
        )
      ).rows[0]?.require_station_pairing;
      if (!pairedMode) {
        const replay = await this.receipt(c, actor, v.operationId, hash);
        if (replay) return replay;
      }
      const locked = await this.attempt(c, exam.id, access.candidate_id);
      const now = await this.now(c);
      const expired = await this.expire(c, locked, now);
      const attempt = expired.attempt;
      if (pairedMode) {
        const gate = await stationGate(c, req, attempt);
        if (!gate.allowed)
          return {
            stationDenied: `This station browser cannot accept this candidate's answer. Move to Station ${gate.targetPosition ?? "assigned"} and sign in there; the timer continues.`,
          };
        const replay = await this.receipt(c, actor, v.operationId, hash);
        if (replay) return replay;
      }
      if (expired.expired)
        return {
          conflict:
            "Station time expired. Only responses already saved on the server were retained. Refresh before continuing.",
        };
      if (v.version !== attempt.version)
        throw new ConflictException(
          "Attempt changed. Refresh its server status before trying again.",
        );
      const {
        rows: [station],
      } = await c.query(
        "SELECT * FROM candidate_station_attempts WHERE attempt_id=$1 AND position=$2",
        [attempt.id, attempt.current_position],
      );
      if (!station) throw new ConflictException("This attempt has ended.");
      let updated;
      if (v.action === "FINISH")
        throw new ConflictException(
          "Stations close automatically at the ten-minute boundary. Early finish and backward navigation are not permitted.",
        );
      if (v.action === "START") {
        if (attempt.team_plan_id)
          throw new ConflictException(
            "Wait for the administrator to start your team together.",
          );
        if (attempt.phase !== "READY")
          throw new ConflictException(
            "This station is already started or the attempt is not ready.",
          );
        updated = await this.update(
          c,
          attempt,
          "RUNNING",
          attempt.current_position,
          new Date(now.getTime() + station.snapshot.durationSeconds * 1000),
          0,
        );
      } else {
        if (attempt.phase !== "RUNNING")
          throw new ConflictException(
            "Responses can only be saved while the station timer is running.",
          );
        if (station.snapshot.stationType === "REST")
          throw new BadRequestException(
            "Rest stations finish automatically when their timer expires and do not accept responses.",
          );
        if (
          station.snapshot.responseMode === "NONE" &&
          (v.action === "SAVE" || v.response !== "")
        )
          throw new BadRequestException(
            "Procedure stations are graded by the examiner checklist and do not accept candidate answers.",
          );
        if (station.snapshot.mcq) {
          try {
            calculateMcq(station.snapshot.mcq, v.response);
          } catch {
            throw new BadRequestException(
              "Choose one of the saved answer options.",
            );
          }
        }
        const accepted = await c.query(
          "UPDATE candidate_station_attempts SET response=$3 WHERE attempt_id=$1 AND position=$2 AND finished_at IS NULL AND clock_timestamp()<$4",
          [attempt.id, attempt.current_position, v.response, attempt.deadline],
        );
        if (!accepted.rowCount) {
          await this.expire(c, attempt, await this.now(c));
          return {
            conflict:
              "The station locked at its deadline. Late answers were not accepted.",
          };
        }
        updated = await this.update(
          c,
          attempt,
          "RUNNING",
          attempt.current_position,
          attempt.deadline,
          0,
        );
      }
      await this.audit(c, null, `CANDIDATE_${v.action}`, attempt.id, {
        examinationId: exam.id,
        candidateId: access.candidate_id,
        position: attempt.current_position,
        version: updated.version,
        operationId: v.operationId,
        responseLength: "response" in v ? v.response.length : undefined,
        acceptedAt: now.toISOString(),
        deadline: updated.deadline,
      });
      const response = { ok: true, version: updated.version };
      await this.record(c, actor, v.operationId, hash, response);
      return response;
    });
    if (result.stationDenied)
      throw new ForbiddenException(result.stationDenied);
    if (result.conflict) throw new ConflictException(result.conflict);
    return result;
  }
  @Post("examinations/:id/attempts/:attemptId/control")
  @UseGuards(SessionGuard)
  @HttpCode(200)
  async control(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("attemptId", new ParseUUIDPipe()) attemptId: string,
    @Body() body: unknown,
  ) {
    const v = parse(candidateControlInput, body);
    if (v.action !== "CANCEL")
      throw new ConflictException(
        "The fixed CAOSCE circuit cannot be paused, resumed or extended: six stations of ten minutes, sixty minutes total.",
      );
    const result = await this.db.transaction(async (c) => {
      await this.staff(c, req);
      const exam = await this.examination(c, id);
      this.open(exam);
      const actor = `staff:${req.principal.id}`,
        hash = tokenHash(
          JSON.stringify({ attemptId, examinationId: id, ...v }),
        );
      const replay = await this.receipt(c, actor, v.operationId, hash);
      if (replay) return replay;
      const {
        rows: [scope],
      } = await c.query(
        "SELECT candidate_id FROM candidate_attempts WHERE id=$1 AND examination_id=$2",
        [attemptId, id],
      );
      if (!scope) throw new NotFoundException("Candidate attempt not found.");
      // Match candidate authentication's admission-before-attempt lock order.
      await c.query(
        "SELECT candidate_id FROM candidate_admissions WHERE examination_id=$1 AND candidate_id=$2 FOR UPDATE",
        [id, scope.candidate_id],
      );
      const {
        rows: [row],
      } = await c.query(
        "SELECT * FROM candidate_attempts WHERE id=$1 AND examination_id=$2 FOR UPDATE",
        [attemptId, id],
      );
      if (!row) throw new NotFoundException("Candidate attempt not found.");
      const now = await this.now(c),
        expired = await this.expire(c, row, now),
        attempt = expired.attempt;
      if (expired.expired)
        return {
          conflict:
            "Station time already expired. Refresh before applying controls to the next station.",
        };
      if (attempt.version !== v.version)
        throw new ConflictException(
          "Candidate attempt changed. Refresh first.",
        );
      if (["FINISHED", "CANCELLED"].includes(attempt.phase))
        throw new ConflictException(
          "Ended attempts cannot be changed or restarted.",
        );
      const phase = "CANCELLED",
        deadline = null,
        remaining = 0;
      await c.query(
        "UPDATE candidate_station_attempts SET finished_at=$3,outcome='CANCELLED' WHERE attempt_id=$1 AND position=$2 AND finished_at IS NULL",
        [attempt.id, attempt.current_position, now],
      );

      await c.query(
        "DELETE FROM candidate_sessions WHERE examination_id=$1 AND candidate_id=$2",
        [id, attempt.candidate_id],
      );
      await c.query(
        "UPDATE candidate_admissions SET active=false,version=version+1 WHERE examination_id=$1 AND candidate_id=$2",
        [id, attempt.candidate_id],
      );
      const updated = await this.update(
        c,
        attempt,
        phase,
        attempt.current_position,
        deadline,
        remaining,
      );
      await this.audit(
        c,
        req.principal.id,
        `CANDIDATE_CONTROL_${v.action}`,
        attempt.id,
        {
          examinationId: id,
          candidateId: attempt.candidate_id,
          reason: v.reason,
          operationId: v.operationId,
          seconds: "seconds" in v ? v.seconds : undefined,
          version: updated.version,
          before: {
            phase: attempt.phase,
            deadline: attempt.deadline,
            remainingMs: Number(attempt.remaining_ms),
          },
          after: {
            phase: updated.phase,
            deadline: updated.deadline,
            remainingMs: Number(updated.remaining_ms),
          },
          appliedAt: now.toISOString(),
        },
      );
      const response = { ok: true, version: updated.version };
      await this.record(c, actor, v.operationId, hash, response);
      return response;
    });
    if (result.conflict) throw new ConflictException(result.conflict);
    return result;
  }
}
@Module({ imports: [IdentityModule], controllers: [DeliveryController] })
export class DeliveryModule {}
