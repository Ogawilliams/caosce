import {
  calculateResultSheet,
  resultSheetPdf,
  sheetSettingsInput,
  SheetSettings,
} from "./result-sheet";
import type { Response } from "express";
import { createHash, randomUUID } from "node:crypto";
import { resultReport, ReportFormat } from "./result-reports";
import { z } from "zod";
import {
  Controller,
  StreamableFile,
  Body,
  BadRequestException,
  ConflictException,
  Patch,
  Post,
  Res,
  HttpCode,
  Get,
  Inject,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Req,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import {
  AuthRequest,
  IdentityModule,
  requirePermission,
  SessionGuard,
} from "./access";
import { Database } from "./db";
import { tokenHash } from "./security";
// This projection reports saved evidence; it does not invent an overall scoring/moderation rule.
export function assembleResults(
  exam: any,
  roster: any[],
  stations: any[],
  assessments: any[],
  attempts: any[],
  answers: any[],
) {
  const procedures = stations.filter((s) => s.station_type === "ASSESSED"),
    questions = stations.filter((s) => s.station_type === "QUESTION");
  const required = 1;
  const candidates = roster.map((candidate) => {
    const attempt = attempts.find((a) => a.candidate_id === candidate.id);
    const procedureMarks = procedures.map((s) => {
      const own = assessments.filter(
        (a) => a.candidate_id === candidate.id && a.station_id === s.id,
      );
      const submitted = own.filter((a) => a.status === "SUBMITTED");
      return {
        id: s.id,
        code: s.code,
        name: s.name,
        weight: s.result_weight ?? s.weight,
        expected: required,
        drafts: own.filter((a) => a.status === "DRAFT").length,
        submitted: submitted.map((a) => ({
          id: a.id,
          examinerId: a.examiner_id,
          examinerName: a.examiner_name,
          stationVersion: a.station_version,
          submittedAt: a.submitted_at,
          percentage: a.calculation.percentage,
          score: a.calculation.score ?? a.calculation.percentage,
          maximumScore: a.calculation.maximumScore ?? 100,
          criticalFail: a.calculation.criticalFail,
        })),
        missing: Math.max(0, required - submitted.length),
        complete: submitted.length === required,
      };
    });
    const questionMarks = questions.map((s) => {
      const answer = answers.find(
        (a) => a.candidate_id === candidate.id && a.station_id === s.id,
      );
      const maximum = answer?.snapshot_maximum ?? s.maximum_score ?? null;
      const scored = answer?.score !== null && answer?.score !== undefined;
      return {
        id: s.id,
        code: s.code,
        name: s.name,
        stationVersion: answer?.station_version ?? s.version,
        outcome: answer?.outcome ?? null,
        weight: s.result_weight ?? 1,
        score: scored ? answer.score : null,
        maximum,
        state: scored
          ? "SCORED"
          : maximum === null
            ? "LEGACY_UNGRADED"
            : answer?.outcome === "CANCELLED"
              ? "CANCELLED"
              : answer?.finished_at
                ? "SCORE_MISSING"
                : "AWAITING_ANSWER",
      };
    });
    const scored = questionMarks.filter((q) => q.state === "SCORED");
    const completeQuestions = questionMarks.every((q) => q.state === "SCORED");
    const missingProcedures = procedureMarks.reduce((n, s) => n + s.missing, 0);
    const criticalReview = procedureMarks.some((s) =>
      s.submitted.some((a) => a.criticalFail),
    );
    const deliveryComplete = attempt
      ? attempt.phase === "FINISHED"
      : questions.length === 0;
    const marksComplete =
      !!exam.marking_opened_at &&
      stations.some((s) => s.station_type !== "REST") &&
      procedureMarks.every((s) => s.complete) &&
      completeQuestions &&
      deliveryComplete;
    return {
      candidate: {
        id: candidate.id,
        fullName: attempt?.candidate_snapshot.fullName ?? candidate.full_name,
        examinationNumber:
          attempt?.candidate_snapshot.examinationNumber ??
          candidate.examination_number,
        active: candidate.active,
        matricNumber:
          attempt?.candidate_snapshot.matricNumber ??
          candidate.matric_number ??
          null,
      },
      attemptPhase: attempt?.phase ?? "NOT_STARTED",
      procedures: procedureMarks,
      questions: questionMarks,
      questionTotal: {
        earned: scored.length ? scored.reduce((n, q) => n + q.score, 0) : null,
        scoredMaximum: scored.reduce((n, q) => n + q.maximum, 0),
        expectedMaximum: questionMarks.some((q) => q.maximum === null)
          ? null
          : questionMarks.reduce((n, q) => n + q.maximum, 0),
        scored: scored.length,
        expected: questionMarks.length,
        complete: completeQuestions,
      },
      missingProcedureSubmissions: missingProcedures,
      missingQuestionScores: questionMarks.length - scored.length,
      criticalReview,
      moderationRequired: procedureMarks.some((s) => s.submitted.length > 1),
      marksComplete,
      official: false,
    };
  });
  return {
    examination: {
      id: exam.id,
      title: exam.title,
      status: exam.status,
      markingMode: exam.marking_mode,
    },
    generatedAt: new Date().toISOString(),
    official: false,
    summary: {
      candidates: candidates.length,
      marksComplete: candidates.filter((c) => c.marksComplete).length,
      missingProcedureSubmissions: candidates.reduce(
        (n, c) => n + c.missingProcedureSubmissions,
        0,
      ),
      missingQuestionScores: candidates.reduce(
        (n, c) => n + c.missingQuestionScores,
        0,
      ),
      criticalReview: candidates.filter((c) => c.criticalReview).length,
    },
    candidates,
  };
}
@Controller("api")
@UseGuards(SessionGuard)
export class ResultsController {
  constructor(@Inject(Database) private db: Database) {}
  @Get("examinations/:id/results-overview") async overview(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.read(req, id);
  }
  @Post("examinations/:id/results-report")
  @HttpCode(200)
  async download(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = z
      .object({ format: z.enum(["SUMMARY", "STATIONS"]) })
      .strict()
      .safeParse(body);
    if (!parsed.success)
      throw new BadRequestException(
        "Choose SUMMARY or STATIONS report format.",
      );
    const report = await this.read(req, id, parsed.data.format);
    if (!("csv" in report) || typeof report.csv !== "string")
      throw new Error("Report generation failed.");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="caosce-working-${parsed.data.format.toLowerCase()}-${id}.csv"`,
    );
    res.setHeader("X-CAOSCE-Report-ID", report.reportId);
    res.setHeader("X-CAOSCE-Report-SHA256", report.hash);
    return report.csv;
  }
  @Patch("examinations/:id/result-sheet-settings") async saveSettings(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
  ) {
    requirePermission(req, "exam:control");
    const input = sheetSettingsInput.safeParse(body);
    if (!input.success)
      throw new BadRequestException(
        input.error.issues.map((i) => i.message).join(" "),
      );
    return this.db.transaction(async (c) => {
      const auth = await c.query(
        "SELECT u.id FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.id=$1 AND s.token_hash=$2 AND s.expires_at>clock_timestamp() AND u.active AND u.role IN ('SUPER_ADMIN','EXAM_ADMIN') FOR SHARE OF u,s",
        [req.principal.id, tokenHash(req.cookies.caosce_session)],
      );
      if (!auth.rowCount) throw new UnauthorizedException();
      if (
        !(
          await c.query("SELECT id FROM examinations WHERE id=$1 FOR UPDATE", [
            id,
          ])
        ).rowCount
      )
        throw new NotFoundException("Examination not found.");
      const current = (
        await c.query(
          "SELECT version FROM result_sheet_settings WHERE examination_id=$1",
          [id],
        )
      ).rows[0];
      if ((current?.version ?? 0) !== input.data.version)
        throw new ConflictException(
          "Result sheet settings changed. Refresh before editing.",
        );
      const { version, ...document } = input.data;
      await c.query(
        "INSERT INTO result_sheet_settings(examination_id,version,document,updated_by) VALUES($1,$2,$3,$4) ON CONFLICT(examination_id) DO UPDATE SET version=excluded.version,document=excluded.document,updated_by=excluded.updated_by,updated_at=clock_timestamp()",
        [id, version + 1, JSON.stringify(document), req.principal.id],
      );
      await c.query(
        "INSERT INTO result_sheet_revisions(examination_id,version,document,actor_id) VALUES($1,$2,$3,$4)",
        [id, version + 1, JSON.stringify(document), req.principal.id],
      );
      await c.query(
        "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,'RESULT_SHEET_SETTINGS_SAVED',$3,$4)",
        [
          randomUUID(),
          req.principal.id,
          id,
          JSON.stringify({
            version: version + 1,
            passMark: document.passMark,
          }),
        ],
      );
      return { version: version + 1 };
    });
  }
  @Post("examinations/:id/result-sheet-pdf")
  @HttpCode(200)
  async pdf(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const report = await this.read(req, id, "PDF");
    if (!("csv" in report) || !Buffer.isBuffer(report.csv))
      throw new Error("PDF generation failed.");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="caosce-result-sheet-${id}.pdf"`,
    );
    res.setHeader("X-CAOSCE-Report-ID", report.reportId);
    res.setHeader("X-CAOSCE-Report-SHA256", report.hash);
    return new StreamableFile(report.csv);
  }
  private async read(
    req: AuthRequest,
    id: string,
    format?: ReportFormat | "PDF",
  ) {
    requirePermission(req, "exam:control");
    return this.db.transaction(async (c) => {
      await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      if (
        !(
          await c.query(
            `SELECT u.id FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.id=$1 AND s.token_hash=$2 AND s.expires_at>clock_timestamp() AND u.active AND u.role IN ('SUPER_ADMIN','EXAM_ADMIN') FOR SHARE OF u,s`,
            [req.principal.id, tokenHash(req.cookies.caosce_session)],
          )
        ).rowCount
      )
        throw new UnauthorizedException();
      const {
        rows: [exam],
      } = await c.query(
        "SELECT id,title,status,marking_mode,marking_opened_at FROM examinations WHERE id=$1",
        [id],
      );
      if (!exam) throw new NotFoundException("Examination not found.");
      const roster = (
        await c.query(
          "SELECT ca.id,ca.full_name,ca.matric_number,ca.active,ce.examination_number FROM candidate_enrolments ce JOIN candidates ca ON ca.id=ce.candidate_id WHERE ce.examination_id=$1 AND ce.active ORDER BY ce.examination_number,ca.id",
          [id],
        )
      ).rows;
      const stations = (
        await c.query(
          "SELECT id,code,name,station_type,weight,result_weight,version,mcq_maximum(mcq) AS maximum_score FROM stations WHERE examination_id=$1 AND active ORDER BY position,id",
          [id],
        )
      ).rows;
      const assessments = (
        await c.query(
          "SELECT a.id,a.station_id,a.candidate_id,a.examiner_id,u.display_name AS examiner_name,a.station_version,a.status,a.calculation,a.submitted_at FROM assessments a JOIN users u ON u.id=a.examiner_id WHERE a.examination_id=$1",
          [id],
        )
      ).rows;
      const attempts = (
        await c.query(
          "SELECT id,candidate_id,candidate_snapshot,phase FROM candidate_attempts WHERE examination_id=$1",
          [id],
        )
      ).rows;
      const answers = (
        await c.query(
          `SELECT a.candidate_id,sa.station_id,sa.station_version,sa.finished_at,sa.outcome,mcq_maximum(sa.snapshot->'mcq') AS snapshot_maximum,q.score,q.maximum_score
    FROM candidate_station_attempts sa JOIN candidate_attempts a ON a.id=sa.attempt_id LEFT JOIN question_auto_scores q ON q.attempt_id=sa.attempt_id AND q.position=sa.position WHERE sa.examination_id=$1`,
          [id],
        )
      ).rows;
      const {
        rows: [storedSettings],
      } = await c.query(
        "SELECT document,version FROM result_sheet_settings WHERE examination_id=$1",
        [id],
      );
      const overview = calculateResultSheet(
        assembleResults(exam, roster, stations, assessments, attempts, answers),
        storedSettings?.document ?? null,
      );
      overview.settingsVersion = storedSettings?.version ?? 0;
      if (!format) return overview;
      if (format === "PDF" && !storedSettings)
        throw new ConflictException(
          "Save the institution branding and result settings before downloading the PDF.",
        );
      const reportId = randomUUID();
      const csv =
        format === "PDF"
          ? await resultSheetPdf(overview, reportId, storedSettings.document)
          : resultReport(overview, format, reportId);
      const hash = createHash("sha256").update(csv).digest("hex");
      await c.query(
        "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,'RESULTS_REPORT_GENERATED',$3,$4)",
        [
          randomUUID(),
          req.principal.id,
          reportId,
          JSON.stringify({
            examinationId: id,
            format,
            generatedAt: overview.generatedAt,
            candidates: overview.candidates.length,
            sha256: hash,
            bytes: Buffer.byteLength(csv),
            settingsVersion: storedSettings?.version ?? 0,
            official: false,
          }),
        ],
      );
      return { csv, reportId, hash };
    });
  }
}
@Module({ imports: [IdentityModule], controllers: [ResultsController] })
export class ResultsModule {}
