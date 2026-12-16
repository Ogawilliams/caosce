import { circuitBlockers, stationKind } from "./circuit";
import { z } from "zod";
import { isDeepStrictEqual } from "node:util";
import {
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
  BadRequestException,
} from "@nestjs/common";
import { PoolClient } from "pg";
import { randomUUID } from "node:crypto";
import { Database } from "./db";
import {
  AuthRequest,
  IdentityModule,
  requirePermission,
  SessionGuard,
} from "./access";
import { assignSchema, parse } from "./people.schemas";
import {
  scorePreviewSchema,
  stationSchema,
  stationShellSchema,
  stationUpdateSchema,
} from "./stations.schemas";
import { previewScore, stationMark, ScoringCriterion } from "./scoring";
const projection = `SELECT s.*,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('id',c.id,'label',c.label,'kind',c.kind,'maxScore',c.max_score,'weight',c.weight,'criticalFail',c.critical_fail,'criticalThreshold',c.critical_threshold) ORDER BY c.position) FROM station_criteria c WHERE c.station_id=s.id),'[]'::jsonb) AS criteria,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('id',u.id,'displayName',u.display_name,'active',u.active) ORDER BY u.display_name,u.id) FROM station_examiner_assignments a JOIN users u ON u.id=a.examiner_id WHERE a.station_id=s.id AND a.active),'[]'::jsonb) AS examiners
 FROM stations s`;
@Controller("api")
@UseGuards(SessionGuard)
export class StationsController {
  constructor(@Inject(Database) private db: Database) {}
  private async write<T>(fn: (c: PoolClient) => Promise<T>) {
    try {
      return await this.db.transaction(fn);
    } catch (e) {
      if ((e as { code?: string }).code === "23505")
        throw new ConflictException(
          "Station code, sequence number or allocation is already in use.",
        );
      throw e;
    }
  }
  private async draft(c: PoolClient, id: string) {
    const {
      rows: [exam],
    } = await c.query("SELECT * FROM examinations WHERE id=$1 FOR UPDATE", [
      id,
    ]);
    if (!exam) throw new NotFoundException("Examination not found.");
    if (exam.status !== "DRAFT")
      throw new ConflictException(
        "Station configuration can only change in a draft examination.",
      );
    return exam;
  }
  private async stationExam(id: string) {
    const {
      rows: [row],
    } = await this.db.pool.query(
      "SELECT examination_id FROM stations WHERE id=$1",
      [id],
    );
    if (!row) throw new NotFoundException("Station not found.");
    return row.examination_id as string;
  }
  private async load(c: PoolClient, id: string) {
    return (await c.query(`${projection} WHERE s.id=$1`, [id])).rows[0];
  }
  private async audit(
    c: PoolClient,
    req: AuthRequest,
    action: string,
    id: string,
    details: unknown,
  ) {
    await c.query(
      "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,$3,$4,$5)",
      [randomUUID(), req.principal.id, action, id, JSON.stringify(details)],
    );
  }
  private async snapshot(c: PoolClient, req: AuthRequest, id: string) {
    const row = await this.load(c, id);
    const { examiners, ...document } = row;
    await c.query(
      "INSERT INTO station_revisions(station_id,version,document,actor_id) VALUES($1,$2,$3,$4)",
      [id, row.version, JSON.stringify(document), req.principal.id],
    );
    return row;
  }
  private async criteria(
    c: PoolClient,
    id: string,
    values: ReturnType<typeof stationSchema.parse>["criteria"],
  ) {
    await c.query("DELETE FROM station_criteria WHERE station_id=$1", [id]);
    for (const [index, v] of values.entries())
      await c.query(
        "INSERT INTO station_criteria(id,station_id,position,label,kind,max_score,weight,critical_fail,critical_threshold) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [
          v.id ?? randomUUID(),
          id,
          index + 1,
          v.label,
          v.kind,
          v.maxScore,
          v.weight,
          v.criticalFail,
          v.criticalThreshold,
        ],
      );
  }
  @Get("examinations/:id/stations") async list(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    requirePermission(req, "station:manage");
    if (
      !(
        await this.db.pool.query("SELECT id FROM examinations WHERE id=$1", [
          id,
        ])
      ).rowCount
    )
      throw new NotFoundException("Examination not found.");
    return (
      await this.db.pool.query(
        `${projection} WHERE s.examination_id=$1 ORDER BY s.active DESC,s.position,s.id`,
        [id],
      )
    ).rows;
  }
  @Post("examinations/:id/stations/shell") async createShell(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
  ) {
    requirePermission(req, "station:manage");
    const v = parse(stationShellSchema, body);
    return this.write(async (c) => {
      await this.draft(c, id);
      return this.insert(c, req, id, {
        ...v,
        durationSeconds: 600,
        candidateInstructions: "",
        examinerInstructions: "",
        competencies: "",
        weight: v.stationType === "ASSESSED" ? 1 : 0,
        criteria: [],
        mcq: null,
        resultWeight: 1,
      });
    });
  }
  @Post("examinations/:id/stations") async create(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
  ) {
    requirePermission(req, "station:manage");
    const v = parse(stationSchema, body);
    if (v.criteria.some((c) => c.id))
      throw new BadRequestException(
        "New checklist identifiers are assigned by the server.",
      );
    return this.write(async (c) => {
      await this.draft(c, id);
      return this.insert(c, req, id, v);
    });
  }
  private async insert(
    c: PoolClient,
    req: AuthRequest,
    id: string,
    v: ReturnType<typeof stationSchema.parse>,
    source?: { id: string; version: number },
  ) {
    if (
      v.position > 6 ||
      v.durationSeconds !== 600 ||
      v.stationType !== stationKind(v.position)
    )
      throw new BadRequestException(
        "CAOSCE stations must be numbered 1-6, odd Procedure/even Question, and exactly 600 seconds each.",
      );
    const stationId = randomUUID();
    await c.query(
      `INSERT INTO stations(id,examination_id,code,name,station_type,position,duration_seconds,candidate_instructions,examiner_instructions,competencies,weight) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        stationId,
        id,
        v.code,
        v.name,
        v.stationType,
        v.position,
        v.durationSeconds,
        v.candidateInstructions,
        v.examinerInstructions,
        v.competencies,
        v.weight,
      ],
    );
    await c.query("UPDATE stations SET mcq=$2 WHERE id=$1", [
      stationId,
      v.mcq ?? null,
    ]);
    await c.query("UPDATE stations SET result_weight=$2 WHERE id=$1", [
      stationId,
      v.resultWeight ?? (v.stationType === "ASSESSED" ? v.weight : 1),
    ]);
    await c.query("UPDATE stations SET maximum_mark=$2 WHERE id=$1", [
      stationId,
      v.stationType === "QUESTION" && v.mcq
        ? v.mcq.maximumScore +
          (v.mcq.additionalQuestions ?? []).reduce(
            (n, q) => n + q.maximumScore,
            0,
          )
        : (v.maximumMark ?? 100),
    ]);
    await this.criteria(c, stationId, v.criteria);
    if (source)
      await c.query(
        "UPDATE stations SET question_bank_id=$2,question_bank_version=$3 WHERE id=$1",
        [stationId, source.id, source.version],
      );
    const row = await this.snapshot(c, req, stationId);
    await this.audit(c, req, "STATION_CREATED", stationId, {
      examinationId: id,
      version: 1,
      questionBankSource: source ?? null,
    });
    return row;
  }
  @Post("examinations/:id/stations/from-question-bank") async fromBank(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
  ) {
    requirePermission(req, "station:manage");
    const v = parse(
      z
        .object({
          questionId: z.uuid(),
          questionVersion: z.number().int().positive(),
          code: z.string(),
          name: z.string().trim().min(2).max(160),
          position: z.number().int().min(1).max(1000),
          durationSeconds: z.number().int().min(30).max(7200),
          resultWeight: z.number().int().min(1).max(10000),
        })
        .strict(),
      body,
    );
    return this.write(async (c) => {
      const exam = await this.draft(c, id);
      const bank = (
        await c.query("SELECT * FROM question_bank WHERE id=$1 FOR SHARE", [
          v.questionId,
        ])
      ).rows[0];
      if (!bank) throw new NotFoundException("Bank question not found.");
      if (!bank.active || bank.version !== v.questionVersion)
        throw new ConflictException(
          "The bank question changed or was archived. Refresh the bank before copying.",
        );
      if (bank.programme_code !== exam.programme_code)
        throw new ConflictException(
          "Choose a question from the examination's programme.",
        );
      const document = bank.document;
      const station = parse(stationSchema, {
        code: v.code,
        name: v.name,
        stationType: "QUESTION",
        position: v.position,
        durationSeconds: v.durationSeconds,
        resultWeight: v.resultWeight,
        candidateInstructions: document.prompt,
        examinerInstructions: "",
        competencies: document.competency,
        weight: 0,
        criteria: [],
        mcq: document.mcq,
      });
      return this.insert(c, req, id, station, {
        id: bank.id,
        version: bank.version,
      });
    });
  }
  @Patch("stations/:id") async update(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
  ) {
    requirePermission(req, "station:manage");
    const v = parse(stationUpdateSchema, body);
    if (
      v.active &&
      (v.position > 6 ||
        v.durationSeconds !== 600 ||
        v.stationType !== stationKind(v.position))
    )
      throw new BadRequestException(
        "Active CAOSCE stations must be numbered 1-6, odd Procedure/even Question, and exactly 600 seconds each. Archive old incompatible stations or correct their configuration.",
      );
    const examId = await this.stationExam(id);
    return this.write(async (c) => {
      await this.draft(c, examId);
      const current = await this.load(c, id);
      if (current.version !== v.version)
        throw new ConflictException(
          "This station changed. Reload it before editing.",
        );
      const existingIds = new Set<string>(
        current.criteria.map((x: { id: string }) => x.id),
      );
      if (v.criteria.some((x) => x.id && !existingIds.has(x.id)))
        throw new ConflictException(
          "A criterion identifier does not belong to this station.",
        );
      if (v.active && v.stationType !== "ASSESSED" && current.examiners.length)
        throw new ConflictException(
          "Remove examiner allocations before changing to a station without a checklist.",
        );
      await c.query(
        `UPDATE stations SET code=$2,name=$3,station_type=$4,position=$5,duration_seconds=$6,candidate_instructions=$7,examiner_instructions=$8,competencies=$9,weight=$10,active=$11,version=version+1 WHERE id=$1`,
        [
          id,
          v.code,
          v.name,
          v.stationType,
          v.position,
          v.durationSeconds,
          v.candidateInstructions,
          v.examinerInstructions,
          v.competencies,
          v.weight,
          v.active,
        ],
      );
      await c.query("UPDATE stations SET mcq=$2 WHERE id=$1", [
        id,
        v.mcq ?? null,
      ]);
      await c.query("UPDATE stations SET result_weight=$2 WHERE id=$1", [
        id,
        v.resultWeight ??
          (v.stationType === "ASSESSED" ? v.weight : current.result_weight),
      ]);
      if (
        v.stationType !== "QUESTION" ||
        v.candidateInstructions !== current.candidate_instructions ||
        !isDeepStrictEqual(v.mcq ?? null, current.mcq ?? null)
      )
        await c.query(
          "UPDATE stations SET question_bank_id=NULL,question_bank_version=NULL WHERE id=$1",
          [id],
        );
      await c.query("UPDATE stations SET maximum_mark=$2 WHERE id=$1", [
        id,
        v.stationType === "QUESTION" && v.mcq
          ? v.mcq.maximumScore +
            (v.mcq.additionalQuestions ?? []).reduce(
              (n, q) => n + q.maximumScore,
              0,
            )
          : (v.maximumMark ?? current.maximum_mark),
      ]);
      await this.criteria(c, id, v.criteria);
      if (!v.active)
        await c.query(
          "UPDATE station_examiner_assignments SET active=false WHERE station_id=$1 AND active",
          [id],
        );
      const row = await this.snapshot(c, req, id);
      await this.audit(c, req, "STATION_UPDATED", id, {
        examinationId: examId,
        version: row.version,
        active: v.active,
        allocationsRevoked: !v.active ? current.examiners.length : 0,
      });
      return row;
    });
  }
  @Get("stations/:id/revisions") async revisions(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    requirePermission(req, "station:manage");
    await this.stationExam(id);
    return (
      await this.db.pool.query(
        "SELECT version,document,actor_id,created_at FROM station_revisions WHERE station_id=$1 ORDER BY version DESC",
        [id],
      )
    ).rows;
  }
  @Post("stations/:id/examiners") async allocate(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
  ) {
    requirePermission(req, "station:manage");
    const v = parse(assignSchema, body);
    const examId = await this.stationExam(id);
    return this.write(async (c) => {
      const exam = await this.draft(c, examId);
      const station = await this.load(c, id);
      if (!station.active || station.station_type !== "ASSESSED")
        throw new ConflictException(
          "Only active procedure stations accept examiner allocations.",
        );
      const {
        rows: [examiner],
      } = await c.query(
        `SELECT u.id,u.active FROM users u JOIN examiner_assignments a ON a.examiner_id=u.id WHERE u.id=$1 AND u.role='EXAMINER' AND a.examination_id=$2 AND a.active FOR UPDATE OF u`,
        [v.examinerId, examId],
      );
      if (!examiner || !examiner.active)
        throw new ConflictException(
          "Choose an active examiner assigned to this examination.",
        );
      if (station.examiners.some((e: { id: string }) => e.id === v.examinerId))
        throw new ConflictException(
          "Examiner is already allocated to this station.",
        );
      if (station.examiners.length >= 25)
        throw new ConflictException(
          "This station has reached its 25-examiner pool limit.",
        );
      await c.query(
        "INSERT INTO station_examiner_assignments(station_id,examiner_id,assigned_by) VALUES($1,$2,$3) ON CONFLICT(station_id,examiner_id) DO UPDATE SET active=true,assigned_by=excluded.assigned_by,assigned_at=now()",
        [id, v.examinerId, req.principal.id],
      );
      await this.audit(c, req, "STATION_EXAMINER_ALLOCATED", id, v);
      return { ok: true };
    });
  }
  @Delete("stations/:id/examiners/:examinerId") async remove(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("examinerId", new ParseUUIDPipe()) examinerId: string,
  ) {
    requirePermission(req, "station:manage");
    const examId = await this.stationExam(id);
    return this.write(async (c) => {
      await this.draft(c, examId);
      const result = await c.query(
        "UPDATE station_examiner_assignments SET active=false WHERE station_id=$1 AND examiner_id=$2 AND active",
        [id, examinerId],
      );
      if (!result.rowCount)
        throw new NotFoundException("Active station allocation not found.");
      await this.audit(c, req, "STATION_EXAMINER_REMOVED", id, { examinerId });
      return { ok: true };
    });
  }
  @Post("stations/:id/score-preview") async score(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
  ) {
    requirePermission(req, "station:manage");
    const v = parse(scorePreviewSchema, body);
    const {
      rows: [row],
    } = await this.db.pool.query(`${projection} WHERE s.id=$1`, [id]);
    if (!row) throw new NotFoundException("Station not found.");
    if (row.version !== v.version)
      throw new ConflictException(
        "This checklist changed. Reload the saved station before previewing.",
      );
    if (row.station_type !== "ASSESSED")
      throw new ConflictException(
        "Only procedure stations support checklist scoring.",
      );
    try {
      const result = previewScore(row.criteria as ScoringCriterion[], v.scores);
      return {
        ...result,
        ...stationMark(result.percentageBasisPoints, row.maximum_mark),
        stationVersion: row.version,
      };
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
  }
  @Get("examinations/:id/station-readiness") async readiness(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    requirePermission(req, "station:manage");
    return this.db.transaction(async (c) => {
      await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      const {
        rows: [exam],
      } = await c.query("SELECT * FROM examinations WHERE id=$1", [id]);
      if (!exam) throw new NotFoundException("Examination not found.");
      const stations = (
        await c.query(
          `${projection} WHERE s.examination_id=$1 AND s.active ORDER BY s.position`,
          [id],
        )
      ).rows;
      const blockers: string[] = circuitBlockers(stations);
      const {
        rows: [counts],
      } = await c.query(
        "SELECT count(*)::int AS total,count(*) FILTER (WHERE NOT c.active)::int AS inactive FROM candidate_enrolments a JOIN candidates c ON c.id=a.candidate_id WHERE a.examination_id=$1 AND a.active",
        [id],
      );
      if (!counts.total) blockers.push("Assign at least one candidate.");
      if (counts.inactive)
        blockers.push(
          "Remove or reactivate inactive candidates in the roster.",
        );
      if (
        !stations.some((s) => ["ASSESSED", "QUESTION"].includes(s.station_type))
      )
        blockers.push(
          "Create at least one active procedure or question station.",
        );
      for (const s of stations) {
        if (s.station_type === "REST") continue;
        if (s.station_type === "QUESTION") {
          if (!s.candidate_instructions.trim())
            blockers.push(`${s.code}: question prompt is missing.`);
          continue;
        }
        if (!s.criteria.length)
          blockers.push(`${s.code}: checklist is missing.`);
        const {
          rows: [allocation],
        } = await c.query(
          `SELECT count(*)::int AS total,count(*) FILTER(WHERE e.active AND u.active)::int AS eligible FROM station_examiner_assignments a JOIN users u ON u.id=a.examiner_id JOIN examiner_assignments e ON e.examination_id=$2 AND e.examiner_id=a.examiner_id WHERE a.station_id=$1 AND a.active`,
          [s.id, id],
        );
        if (allocation.total < 1 || allocation.eligible !== allocation.total)
          blockers.push(`${s.code}: requires at least one active examiner.`);
      }
      return {
        configurationComplete: blockers.length === 0,
        blockers,
        stationCount: stations.length,
        totalDurationSeconds: stations.reduce(
          (sum, s) => sum + s.duration_seconds,
          0,
        ),
        deliveryAvailable: false,
      };
    });
  }
  @Get("examiner/stations") async ownStations(@Req() req: AuthRequest) {
    if (req.principal.role !== "EXAMINER") throw new ForbiddenException();
    const rows = (
      await this.db.pool.query(
        `${projection} WHERE s.active AND EXISTS (SELECT 1 FROM station_examiner_assignments a JOIN examiner_assignments e ON e.examination_id=s.examination_id AND e.examiner_id=a.examiner_id WHERE a.station_id=s.id AND a.examiner_id=$1 AND a.active AND e.active) ORDER BY s.examination_id,s.position`,
        [req.principal.id],
      )
    ).rows;
    return rows.map(({ examiners, created_at, ...s }) => s);
  }
}
@Module({ imports: [IdentityModule], controllers: [StationsController] })
export class StationsModule {}
