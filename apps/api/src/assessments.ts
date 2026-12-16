import { circuitBlockers } from "./circuit";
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
  Put,
  Req,
  UseGuards,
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
import { parse } from "./people.schemas";
import { assessmentInput, markingControlInput } from "./assessments.schemas";
import { calculateChecklist, stationMark, ScoringCriterion } from "./scoring";
import { stationSchema } from "./stations.schemas";
import { tokenHash } from "./security";
function publicAssessment(r: any) {
  return {
    id: r.id,
    version: r.version,
    status: r.status,
    stationVersion: r.station_version,
    scores: r.scores,
    comment: r.comment,
    calculation: r.calculation,
    submittedAt: r.submitted_at,
    updatedAt: r.updated_at,
    candidate: r.candidate_snapshot,
    checklist: r.checklist_snapshot,
  };
}
@Controller("api")
@UseGuards(SessionGuard)
export class AssessmentsController {
  constructor(@Inject(Database) private db: Database) {}
  private examiner(req: AuthRequest) {
    if (req.principal.role !== "EXAMINER") throw new ForbiddenException();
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
  private async receipt(
    c: PoolClient,
    req: AuthRequest,
    operationId: string,
    requestHash: string,
  ) {
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      `marking-operation:${req.principal.id}:${operationId}`,
    ]);
    const {
      rows: [row],
    } = await c.query(
      "SELECT request_hash,response FROM marking_operations WHERE actor_id=$1 AND operation_id=$2",
      [req.principal.id, operationId],
    );
    if (row && row.request_hash !== requestHash)
      throw new ConflictException(
        "This operation identifier was already used for a different request.",
      );
    return row?.response;
  }
  private async recordReceipt(
    c: PoolClient,
    req: AuthRequest,
    operationId: string,
    requestHash: string,
    response: unknown,
  ) {
    await c.query(
      "INSERT INTO marking_operations(actor_id,operation_id,request_hash,response) VALUES($1,$2,$3,$4)",
      [req.principal.id, operationId, requestHash, JSON.stringify(response)],
    );
  }
  private async context(c: PoolClient, req: AuthRequest, stationId: string) {
    this.examiner(req);
    const {
      rows: [exam],
    } = await c.query(
      "SELECT e.* FROM examinations e JOIN stations s ON s.examination_id=e.id WHERE s.id=$1 FOR SHARE OF e",
      [stationId],
    );
    if (!exam) throw new NotFoundException("Assigned station not found.");
    const {
      rows: [user],
    } = await c.query(
      "SELECT id FROM users WHERE id=$1 AND active AND role='EXAMINER' FOR SHARE",
      [req.principal.id],
    );
    if (!user) throw new ForbiddenException();
    const {
      rows: [station],
    } = await c.query(
      `SELECT s.*,r.document FROM stations s JOIN station_revisions r ON r.station_id=s.id AND r.version=s.version JOIN station_examiner_assignments a ON a.station_id=s.id JOIN examiner_assignments e ON e.examination_id=s.examination_id AND e.examiner_id=a.examiner_id WHERE s.id=$1 AND s.active AND s.station_type='ASSESSED' AND a.examiner_id=$2 AND a.active AND e.active`,
      [stationId, req.principal.id],
    );
    if (!station) throw new NotFoundException("Assigned station not found.");
    const configured = (
      await c.query(
        "SELECT position,station_type,duration_seconds,mcq FROM stations WHERE examination_id=$1 AND active",
        [exam.id],
      )
    ).rows;
    exam.protocol_valid = circuitBlockers(configured).length === 0;
    return { exam, station };
  }
  private async candidate(c: PoolClient, examId: string, candidateId: string) {
    const {
      rows: [row],
    } = await c.query(
      `SELECT c.id,c.full_name AS "fullName",c.matric_number AS "matricNumber",a.examination_number AS "examinationNumber",c.programme_code AS "programmeCode",c.academic_session AS "academicSession" FROM candidate_enrolments a JOIN candidates c ON c.id=a.candidate_id WHERE a.examination_id=$1 AND c.id=$2 AND a.active AND c.active`,
      [examId, candidateId],
    );
    if (!row) throw new NotFoundException("Assigned candidate not found.");
    return row;
  }
  @Get("examiner/stations/:id/candidates") async candidates(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.db.transaction(async (c) => {
      const { exam } = await this.context(c, req, id);
      return (
        await c.query(
          `SELECT c.id,c.full_name AS "fullName",c.matric_number AS "matricNumber",e.examination_number AS "examinationNumber",CASE WHEN EXISTS(SELECT 1 FROM assessments done WHERE done.station_id=$2 AND done.candidate_id=c.id AND done.status='SUBMITTED' AND done.examiner_id<>$3) THEN 'GRADED_BY_OTHER' ELSE COALESCE(a.status,'NOT_STARTED') END AS "assessmentStatus" FROM candidate_enrolments e JOIN candidates c ON c.id=e.candidate_id LEFT JOIN assessments a ON a.station_id=$2 AND a.candidate_id=c.id AND a.examiner_id=$3 WHERE e.examination_id=$1 AND e.active AND c.active ORDER BY c.full_name,c.id`,
          [exam.id, id, req.principal.id],
        )
      ).rows;
    });
  }
  @Get("examiner/stations/:id/candidates/:candidateId/assessment") async read(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("candidateId", new ParseUUIDPipe()) candidateId: string,
  ) {
    return this.db.transaction(async (c) => {
      const { exam, station } = await this.context(c, req, id);
      const candidate = await this.candidate(c, exam.id, candidateId);
      const {
        rows: [row],
      } = await c.query(
        "SELECT * FROM assessments WHERE station_id=$1 AND candidate_id=$2 AND examiner_id=$3",
        [id, candidateId, req.principal.id],
      );
      const alreadyGraded = (
        await c.query(
          "SELECT 1 FROM assessments WHERE station_id=$1 AND candidate_id=$2 AND status='SUBMITTED' AND examiner_id<>$3",
          [id, candidateId, req.principal.id],
        )
      ).rowCount;
      return {
        alreadyGraded: !!alreadyGraded,
        assessment: row ? publicAssessment(row) : null,
        stationVersion: station.version,
        checklist: station.document,
        candidate,
        allowComments: exam.allow_examiner_comments,
        examStatus: exam.status,
        canEdit:
          !!exam.marking_opened_at &&
          exam.protocol_valid &&
          exam.status === "ACTIVE" &&
          row?.status !== "SUBMITTED" &&
          !alreadyGraded,
      };
    });
  }
  private async mutate(
    req: AuthRequest,
    stationId: string,
    candidateId: string,
    body: unknown,
    submit: boolean,
  ) {
    this.examiner(req);
    const v = parse(assessmentInput, body);
    const requestHash = tokenHash(
      JSON.stringify({ stationId, candidateId, submit, ...v }),
    );
    return this.db.transaction(async (c) => {
      const { exam, station } = await this.context(c, req, stationId);
      const candidate = await this.candidate(c, exam.id, candidateId);
      const replay = await this.receipt(c, req, v.operationId, requestHash);
      if (replay) return replay;
      if (!exam.protocol_valid)
        throw new ConflictException(
          "This examination does not meet the six-station CAOSCE protocol. Review its configuration before marking.",
        );
      if (!exam.marking_opened_at || exam.status !== "ACTIVE")
        throw new ConflictException(
          "Examiner marking is not open. Ask an administrator to open or resume marking.",
        );
      if (station.version !== v.stationVersion)
        throw new ConflictException(
          "The station checklist changed. Reload before saving.",
        );
      if (!exam.allow_examiner_comments && v.comment)
        throw new BadRequestException(
          "Examiner comments are disabled for this examination.",
        );
      await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
        `assessment:${stationId}:${candidateId}`,
      ]);
      const graded = (
        await c.query(
          "SELECT 1 FROM assessments WHERE station_id=$1 AND candidate_id=$2 AND status='SUBMITTED'",
          [stationId, candidateId],
        )
      ).rowCount;
      if (graded)
        throw new ConflictException(
          "This student has already been graded at this Procedure station. A second grading is not permitted.",
        );
      const {
        rows: [existing],
      } = await c.query(
        "SELECT * FROM assessments WHERE station_id=$1 AND candidate_id=$2 AND examiner_id=$3 FOR UPDATE",
        [stationId, candidateId, req.principal.id],
      );
      if (existing?.status === "SUBMITTED")
        throw new ConflictException(
          "This assessment has been submitted and is read-only.",
        );
      if ((existing?.version ?? 0) !== v.version)
        throw new ConflictException(
          "This assessment changed in another tab or request. Reload the saved assessment before editing.",
        );
      const criteria = station.document.criteria as ScoringCriterion[];
      const definitions = new Map(criteria.map((x) => [x.id, x]));
      const seen = new Set<string>();
      for (const s of v.scores) {
        const definition = definitions.get(s.criterionId);
        if (
          !definition ||
          seen.has(s.criterionId) ||
          s.score > definition.maxScore
        )
          throw new BadRequestException(
            "Checklist scores must be unique, known criteria within their maximum.",
          );
        seen.add(s.criterionId);
      }
      let calculation = null;
      if (submit) {
        try {
          const calculated = calculateChecklist(criteria, v.scores);
          calculation = {
            ...calculated,
            ...stationMark(
              calculated.percentageBasisPoints,
              station.document.maximum_mark ?? 100,
            ),
            algorithm: "WEIGHTED_CHECKLIST_V1",
            published: false,
          };
        } catch (e) {
          throw new BadRequestException((e as Error).message);
        }
      }
      const id = existing?.id ?? randomUUID();
      let row;
      if (existing) {
        ({
          rows: [row],
        } = await c.query(
          `UPDATE assessments SET scores=$2,comment=$3,status=$4,version=version+1,calculation=$5,updated_at=now(),submitted_at=CASE WHEN $4='SUBMITTED' THEN now() ELSE NULL END WHERE id=$1 RETURNING *`,
          [
            id,
            JSON.stringify(v.scores),
            v.comment,
            submit ? "SUBMITTED" : "DRAFT",
            calculation ? JSON.stringify(calculation) : null,
          ],
        ));
      } else {
        ({
          rows: [row],
        } = await c.query(
          `INSERT INTO assessments(id,examination_id,station_id,candidate_id,examiner_id,station_version,checklist_snapshot,candidate_snapshot,scores,comment,status,version,calculation,submitted_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,1,$12,CASE WHEN $11='SUBMITTED' THEN now() ELSE NULL END) RETURNING *`,
          [
            id,
            exam.id,
            stationId,
            candidateId,
            req.principal.id,
            station.version,
            JSON.stringify(station.document),
            JSON.stringify(candidate),
            JSON.stringify(v.scores),
            v.comment,
            submit ? "SUBMITTED" : "DRAFT",
            calculation ? JSON.stringify(calculation) : null,
          ],
        ));
      }
      await this.audit(
        c,
        req,
        submit ? "ASSESSMENT_SUBMITTED" : "ASSESSMENT_DRAFT_SAVED",
        id,
        {
          examinationId: exam.id,
          stationId,
          candidateId,
          version: row.version,
          stationVersion: station.version,
          operationId: v.operationId,
        },
      );
      const response = { assessment: publicAssessment(row) };
      await this.recordReceipt(c, req, v.operationId, requestHash, response);
      return response;
    });
  }
  @Put("examiner/stations/:id/candidates/:candidateId/assessment")
  @HttpCode(200)
  save(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("candidateId", new ParseUUIDPipe()) candidateId: string,
    @Body() body: unknown,
  ) {
    return this.mutate(req, id, candidateId, body, false);
  }
  @Post("examiner/stations/:id/candidates/:candidateId/assessment/submit")
  @HttpCode(200)
  submit(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("candidateId", new ParseUUIDPipe()) candidateId: string,
    @Body() body: unknown,
  ) {
    return this.mutate(req, id, candidateId, body, true);
  }
  private async progress(c: PoolClient, examId: string) {
    return (
      await c.query(
        `SELECT s.id,s.code,s.name,(SELECT count(*)::int FROM candidate_enrolments e WHERE e.examination_id=s.examination_id AND e.active) AS candidates,(SELECT count(*)::int FROM station_examiner_assignments a WHERE a.station_id=s.id AND a.active) AS examiners,(SELECT count(*)::int FROM assessments a WHERE a.station_id=s.id AND a.status='DRAFT' AND NOT EXISTS(SELECT 1 FROM assessments done WHERE done.station_id=a.station_id AND done.candidate_id=a.candidate_id AND done.status='SUBMITTED')) AS drafts,(SELECT count(*)::int FROM assessments a WHERE a.station_id=s.id AND a.status='SUBMITTED') AS submitted FROM stations s WHERE s.examination_id=$1 AND s.active AND s.station_type='ASSESSED' ORDER BY s.position`,
        [examId],
      )
    ).rows.map((s) => ({ ...s, expected: s.candidates }));
  }
  @Get("examinations/:id/marking") async overview(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    requirePermission(req, "exam:control");
    return this.db.transaction(async (c) => {
      await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      const {
        rows: [exam],
      } = await c.query(
        "SELECT id,title,status,version,marking_opened_at,marking_closed_at,allow_examiner_comments FROM examinations WHERE id=$1",
        [id],
      );
      if (!exam) throw new NotFoundException("Examination not found.");
      const stations = await this.progress(c, id);
      return {
        exam,
        stations,
        expected: stations.reduce((n, s) => n + s.expected, 0),
        submitted: stations.reduce((n, s) => n + s.submitted, 0),
        drafts: stations.reduce((n, s) => n + s.drafts, 0),
        candidateDeliveryAvailable: true,
      };
    });
  }
  private async validateOpening(c: PoolClient, exam: any) {
    const blockers: string[] = [];
    const {
      rows: [roster],
    } = await c.query(
      `SELECT count(*)::int AS total,count(*) FILTER(WHERE NOT c.active OR c.programme_code<>$2 OR c.academic_session<>$3)::int AS invalid FROM candidate_enrolments a JOIN candidates c ON c.id=a.candidate_id WHERE a.examination_id=$1 AND a.active`,
      [exam.id, exam.programme_code, exam.academic_session],
    );
    if (!roster.total) blockers.push("Assign at least one candidate.");
    if (roster.invalid)
      blockers.push("Candidate roster has inactive or mismatched records.");
    if (roster.total > exam.candidate_capacity)
      blockers.push("Candidate capacity exceeded.");
    const stations = (
      await c.query(
        "SELECT s.*,r.document FROM stations s LEFT JOIN station_revisions r ON r.station_id=s.id AND r.version=s.version WHERE s.examination_id=$1 AND s.active ORDER BY s.position",
        [exam.id],
      )
    ).rows;
    if (
      !stations.some((s) => ["ASSESSED", "QUESTION"].includes(s.station_type))
    )
      blockers.push("Create a procedure or question station.");
    blockers.push(...circuitBlockers(stations));
    for (const s of stations) {
      if (s.station_type === "REST") continue;
      const doc = s.document;
      const valid =
        doc &&
        stationSchema.safeParse({
          code: s.code,
          name: s.name,
          stationType: s.station_type,
          position: s.position,
          durationSeconds: s.duration_seconds,
          candidateInstructions: s.candidate_instructions,
          examinerInstructions: s.examiner_instructions,
          competencies: s.competencies,
          weight: s.weight,
          criteria: doc.criteria,
          mcq: s.mcq,
        }).success;
      if (
        !valid ||
        !s.candidate_instructions.trim() ||
        (s.station_type === "ASSESSED" && !s.examiner_instructions.trim())
      )
        blockers.push(
          `${s.code}: save valid station content and the required instructions.`,
        );
      if (s.station_type === "QUESTION") continue;
      if (!doc?.criteria?.length)
        blockers.push(
          `${s.code}: checklist is missing. Configure the station before opening marking.`,
        );
      const {
        rows: [allocations],
      } = await c.query(
        `SELECT count(*)::int AS total,count(*) FILTER(WHERE u.active AND e.active)::int AS eligible FROM station_examiner_assignments a JOIN users u ON u.id=a.examiner_id JOIN examiner_assignments e ON e.examination_id=$2 AND e.examiner_id=a.examiner_id WHERE a.station_id=$1 AND a.active`,
        [s.id, exam.id],
      );
      if (allocations.total < 1 || allocations.eligible !== allocations.total)
        blockers.push(`${s.code}: allocate at least one eligible examiner.`);
    }
    if (blockers.length)
      throw new ConflictException(`Marking cannot open. ${blockers.join(" ")}`);
  }
  @Post("examinations/:id/marking/control") @HttpCode(200) async control(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
  ) {
    requirePermission(req, "exam:control");
    const v = parse(markingControlInput, body);
    const requestHash = tokenHash(JSON.stringify({ examinationId: id, ...v }));
    return this.db.transaction(async (c) => {
      const {
        rows: [exam],
      } = await c.query("SELECT * FROM examinations WHERE id=$1 FOR UPDATE", [
        id,
      ]);
      if (!exam) throw new NotFoundException("Examination not found.");
      const replay = await this.receipt(c, req, v.operationId, requestHash);
      if (replay) return replay;
      if (exam.version !== v.version)
        throw new ConflictException(
          "Examination controls changed. Refresh before trying again.",
        );
      const target = {
        OPEN: "ACTIVE",
        PAUSE: "PAUSED",
        RESUME: "ACTIVE",
        CLOSE: "COMPLETED",
      }[v.action];
      if (v.action === "OPEN") {
        if (exam.status !== "DRAFT" || exam.marking_opened_at)
          throw new ConflictException(
            "Only an unopened draft can open for marking.",
          );
        await this.validateOpening(c, exam);
      } else {
        if (!exam.marking_opened_at)
          throw new ConflictException("Marking has not been opened.");
        if (v.allowComments !== undefined)
          throw new BadRequestException(
            "Comment policy is fixed when marking opens.",
          );
        if (
          (v.action === "PAUSE" && exam.status !== "ACTIVE") ||
          (v.action === "RESUME" && exam.status !== "PAUSED") ||
          (v.action === "CLOSE" && !["ACTIVE", "PAUSED"].includes(exam.status))
        )
          throw new ConflictException(
            "This marking transition is not permitted.",
          );
        if (v.action === "RESUME") await this.validateOpening(c, exam);
        if (v.action === "CLOSE") {
          const running = await c.query(
            "SELECT 1 FROM candidate_attempts WHERE examination_id=$1 AND phase NOT IN ('FINISHED','CANCELLED') LIMIT 1",
            [id],
          );
          if (running.rowCount)
            throw new ConflictException(
              "Finish or explicitly cancel every started candidate attempt before closing marking.",
            );
          const progress = await this.progress(c, id);
          if (progress.some((s) => s.submitted !== s.expected || s.drafts > 0))
            throw new ConflictException(
              "Every allocated assessment must be submitted before closing.",
            );
        }
      }
      const {
        rows: [updated],
      } = await c.query(
        `UPDATE examinations SET status=$2,version=version+1,allow_examiner_comments=CASE WHEN $3='OPEN' THEN $4 ELSE allow_examiner_comments END,marking_opened_at=CASE WHEN $3='OPEN' THEN now() ELSE marking_opened_at END,marking_closed_at=CASE WHEN $3='CLOSE' THEN now() ELSE marking_closed_at END WHERE id=$1 RETURNING id,status,version,marking_opened_at,marking_closed_at,allow_examiner_comments`,
        [id, target, v.action, v.allowComments ?? true],
      );
      await this.audit(c, req, `MARKING_${v.action}`, id, {
        from: exam.status,
        to: target,
        reason: v.reason,
        operationId: v.operationId,
        version: updated.version,
      });
      const response = { exam: updated, candidateDeliveryAvailable: true };
      await this.recordReceipt(c, req, v.operationId, requestHash, response);
      return response;
    });
  }
}
@Module({ imports: [IdentityModule], controllers: [AssessmentsController] })
export class AssessmentsModule {}
