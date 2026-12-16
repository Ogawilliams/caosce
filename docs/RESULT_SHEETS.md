# Result statistics, branded PDF sheets and examiner pools - release 0.13

## User-approved rules

On 23 October 2026 the user specified: pass mark 50%; completed station marks listed individually in the result sheet; each station contributes according to its configured weight; multiple examiners may be assigned to a Procedure station to handle different students; a student may receive only one final grading at a particular Procedure station. This supersedes earlier independent single/dual grading of the same student. No claim of NMCN certification or compliance is made.

Procedure examiner pools accept up to 25 allocated examiners per station, within the existing examination examiner limits. The number of stations is independent of the pool size. Opening requires at least one eligible examiner and no inactive allocations. Expected Procedure submissions are candidates x Procedure stations, not candidates x examiners. Examiner lists show students already graded by another examiner. The API rejects further saves/submissions for those students; repeat receipts for the original successful request remain safe.

A shared station/candidate advisory lock, database trigger and partial unique index prevent competing final submissions. Tests include a 12-examiner allocation pool and two simultaneous examiners submitting the same student's Procedure assessment: exactly one succeeds. Unsubmitted drafts from other examiners are retained privately, not counted as additional required marks, and cannot replace a submitted grade. Existing historical duplicate submissions remain immutable and are not silently averaged or discarded; they keep the result pending for review.

## Weighted totals and statistics

Each completed Procedure station uses its one submitted checklist percentage. Each automatically scored Question uses score/maximum, normalized to a percentage. The overall percentage is the weighted mean across required stations, using integer rational arithmetic and half-up rounding to two decimals, then compared with the configured pass mark (default/user-approved 50%). For example, Procedure 75% at weight 2 plus Question 2/4 at weight 1 gives 66.67%, PASS. Critical-checklist flags remain visible for review; this release does not add an automatic critical-fail override to the approved percentage rule.

A total/Pass/Fail is computed only when all required marks and required candidate delivery are complete. Partial, cancelled, ungraded legacy and historical duplicate-grading records stay pending. These are working classifications, not publication or institutional approval.

Results has three labelled, coloured cards: Total submitted is blue (complete candidate results and percent of enrolled candidates); Pass is green; Fail is red. Pass/fail percentages use the number of classified results as denominator. Pending/incomplete counts are shown separately. With no classified results, both percentages are zero and no pending candidate is counted as a fail.

Migration 009 introduces a result_weight independent of checklist scoring. Existing Procedure weights initialize from their configured station weight; Question/rest result weights default to 1. Rest stations are excluded from totals. The default Question weight is visible/editable in Question setup; Procedure's existing station weight controls its result weight. Subsequent changes remain restricted to draft examinations and are recorded in immutable station revisions. Existing station/checklist histories are not rewritten.

## PDF layout and branding

Under Results, open **Institution branding and result sheet settings**. Enter the institution name and optional address/subtitle, choose the brand colour and optionally upload a PNG logo (16 KB, up to 1000 pixels per side). Save settings to enable **Download result sheet (PDF)**. The institution's actual name/logo is not guessed or filled with demo data. Settings are per examination, version-checked, audited and appended to a protected revision history. Pass mark defaults to 50 and is explicitly editable for future institutional configuration; saving it recalculates working totals without changing station marks.

The PDF is A4 landscape with institution branding at the top, examination/pass-mark/statistics information, then one horizontal table:

Serial number | Candidate name | Matric number | Exams attempted score | Total score | Remarks

Completed station marks list codes with Procedure percentages or Question earned/maximum marks. Missing/incomplete totals say Pending. Remarks show PASS in green, FAIL in red, or the pending/cancelled state; critical flags are also retained. Matric numbers come from the candidate snapshot when available, otherwise the registered candidate record. Long names wrap, table headers/branding repeat across pages, and very long station lists continue with the same serial/candidate identity. Page numbers, timestamp and report reference appear in the footer. PDFKit embeds the distributed DejaVu Sans font; its copyright/license is retained under assets/fonts/.

## API, audit and limits

PATCH /api/examinations/:id/result-sheet-settings saves strict versioned branding/pass-mark settings for an active administrative session. POST /api/examinations/:id/result-sheet-pdf generates an actual application/pdf attachment from the consistent results snapshot and saved configuration. Anonymous/candidate/examiner access is denied. Generation is audited with report reference, SHA-256, bytes and settings version before serving; an audit failure returns an error instead of a PDF. Existing CSV exports remain available.

Migration 010 preserves existing assessment rows and adds enforcement for one final Procedure grade. Legacy marking_mode values are retained for compatibility but no longer imply two graders per student; the new UI offers the examiner-pool model. No submitted assessment is rewritten by the migration.

Institutional approval/publication/withholding, attendance eligibility, correcting a finalized grade, comprehensive logo/image validation, global branding profiles, institutional load/security/recovery acceptance and verified professional-body compliance remain unfinished. Keep the assets/ directory with the application and run the backend from the project root as in the existing start instructions.
