import type { assembleResults } from "./results";
type Overview = ReturnType<typeof assembleResults>;
export type ReportFormat = "SUMMARY" | "STATIONS";
// Quote every field and neutralize spreadsheet formula prefixes in untrusted text.
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  text = text.replace(/\u0000/g, "");
  if (
    /^[\s\u0001-\u001f\u007f-\u009f]*[=+@\-＝＋－＠]/u.test(text) ||
    /^[\t\r]/u.test(text)
  )
    text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}
export function resultReport(
  overview: Overview,
  format: ReportFormat,
  reportId: string,
) {
  const prefix = [
    reportId,
    "WORKING - NOT APPROVED",
    overview.generatedAt,
    overview.examination.id,
    overview.examination.title,
    overview.examination.status,
    overview.examination.markingMode,
  ];
  const common = [
    "Report ID",
    "Report status",
    "Generated UTC",
    "Examination ID",
    "Examination title",
    "Examination status",
    "Marking mode",
  ];
  const headers =
    format === "SUMMARY"
      ? [
          "Row type",
          "Examination number",
          "Candidate name",
          "Candidate ID",
          "Candidate active",
          "Attempt phase",
          "Marks complete",
          "Question marks earned",
          "Scored Question maximum",
          "Full Question maximum",
          "Questions scored",
          "Questions expected",
          "Missing Procedure submissions",
          "Missing Question scores",
          "Critical checklist review",
          "Dual moderation pending",
        ]
      : [
          "Row type",
          "Examination number",
          "Candidate name",
          "Candidate ID",
          "Attempt phase",
          "Marks complete",
          "Station code",
          "Station name",
          "Station type",
          "Station revision",
          "Examiner name",
          "Examiner ID",
          "Procedure percentage",
          "Question score",
          "Question maximum",
          "Critical checklist flag",
          "Expected Procedure submissions",
          "Missing Procedure submissions",
          "State",
          "Outcome",
        ];
  const rows: unknown[][] = [
    [...common, ...headers],
    [...prefix, "REPORT", ...Array(headers.length - 1).fill("")],
  ];
  for (const c of overview.candidates) {
    const candidate = [
      c.candidate.examinationNumber,
      c.candidate.fullName,
      c.candidate.id,
    ];
    if (format === "SUMMARY")
      rows.push([
        ...prefix,
        "CANDIDATE",
        ...candidate,
        c.candidate.active,
        c.attemptPhase,
        c.marksComplete,
        c.questionTotal.earned,
        c.questionTotal.scoredMaximum,
        c.questionTotal.expectedMaximum,
        c.questionTotal.scored,
        c.questionTotal.expected,
        c.missingProcedureSubmissions,
        c.missingQuestionScores,
        c.criticalReview,
        c.moderationRequired,
      ]);
    else {
      const base = [...candidate, c.attemptPhase, c.marksComplete];
      rows.push([
        ...prefix,
        "CANDIDATE",
        ...base,
        ...Array(headers.length - 6).fill(""),
      ]);
      for (const s of c.procedures) {
        for (const a of s.submitted)
          rows.push([
            ...prefix,
            "PROCEDURE_SUBMITTED",
            ...base,
            s.code,
            s.name,
            "PROCEDURE",
            a.stationVersion,
            a.examinerName,
            a.examinerId,
            a.percentage,
            null,
            null,
            a.criticalFail,
            s.expected,
            s.missing,
            "SUBMITTED",
            null,
          ]);
        if (s.missing > 0)
          rows.push([
            ...prefix,
            "PROCEDURE_MISSING",
            ...base,
            s.code,
            s.name,
            "PROCEDURE",
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            s.expected,
            s.missing,
            "AWAITING_SUBMISSION",
            null,
          ]);
      }
      for (const q of c.questions)
        rows.push([
          ...prefix,
          "QUESTION",
          ...base,
          q.code,
          q.name,
          "QUESTION",
          q.stationVersion,
          null,
          null,
          null,
          q.score,
          q.maximum,
          null,
          null,
          null,
          q.state,
          q.outcome,
        ]);
    }
  }
  return (
    "\ufeff" +
    rows.map((row) => row.map(csvCell).join(",")).join("\r\n") +
    "\r\n"
  );
}
