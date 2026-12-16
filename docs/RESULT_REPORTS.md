# Working results downloads - release 0.12

Release 0.13 adopts the user-clarified [examiner-pool, one-final-grading model and weighted 50% result rules](RESULT_SHEETS.md), with coloured statistics and branded PDF sheets. Earlier dual-grading/combination and unavailable-PDF descriptions are historical.

In **Results**, select an examination, then choose **Download full summary (CSV)** or **Download station marks (CSV)**. Files can be imported into spreadsheet applications. Both reports include the full current active-enrolment roster regardless of the screen's name search. They are working copies, not approved or published examination results.

## Contents

Every row includes the report reference, WORKING - NOT APPROVED status, UTC generation timestamp, examination identity/title/status and marking mode. A REPORT metadata row is retained even when no candidates exist.

The summary contains one CANDIDATE row per enrolled student, candidate active/delivery status, evidence-completeness indicator, recorded Question marks, scored and full maxima, expected counts, missing marks, critical checklist review and pending dual-moderation indicators. Missing scores are blank, not zero; a legitimate automatic zero remains numeric zero. A missing full Question maximum (legacy questions) is blank.

The station report contains candidate metadata rows, one PROCEDURE_SUBMITTED row per examiner submission, PROCEDURE_MISSING rows with explicit missing counts, and QUESTION rows for Question stations. Procedure percentages and examiner identity remain separate in dual marking. Question rows contain automatic scores and completion state, including ungraded legacy/missing records. No overall percentage, pass/fail or publication decision is generated.

Answer keys, student responses, raw checklist entries, private examiner draft values/comments and provisional-review feedback are excluded. Marking/attendance/publication rules remain as documented in [RESULTS_OVERVIEW.md](RESULTS_OVERVIEW.md).

## Endpoint, security and audit

POST /api/examinations/:id/results-report accepts only {format:"SUMMARY"} or {format:"STATIONS"}. An active SUPER_ADMIN/EXAM_ADMIN session with exam:control permission is required and rechecked inside the transaction. Existing trusted-Origin checks apply. Candidates and examiners cannot download these administrative reports. Bad format returns 400, missing examination 404 and unauthorized/forbidden sessions 401/403.

The overview and export share the same repeatable-read PostgreSQL snapshot builder. CSV generation and the RESULTS_REPORT_GENERATED audit entry complete within that transaction. If audit insertion fails, the server returns an error instead of a file. This introduces no new migration and changes no marks. Each generation creates a new reference; a retry may generate another working report and audit event, without duplicating or altering scores.

Responses use text/csv with UTF-8 BOM, CRLF rows, explicit attachment disposition, no-store and X-CAOSCE-Report-ID/X-CAOSCE-Report-SHA256 headers. Audit metadata contains examination/reference, format, candidate count, timestamp, UTF-8 byte count, SHA-256 of the exact served CSV and official:false. It does not store the report's candidate names or mark contents. The server does not retain an additional file copy. The browser downloads the response and releases its temporary object URL.

Every CSV cell is quoted and embedded quotes doubled; Unicode and embedded newlines are preserved. Formula-like spreadsheet prefixes, including prefixes after whitespace and full-width variants, are neutralized with an apostrophe. The file is a data report, not a workbook with formulas. When importing identifiers with leading zeroes, configure the spreadsheet's identifier columns as text to retain their formatting.

PDF/XLSX layouts, approved final reports, publication/withholding, signature verification UI, automated delivery, pagination/large-report performance and institutional/security acceptance remain pending. Do not use these working exports as approved examination certificates.
