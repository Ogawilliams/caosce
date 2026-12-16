# Working results overview - release 0.11

Release 0.13 adopts the user-clarified [examiner-pool, one-final-grading model and weighted 50% result rules](RESULT_SHEETS.md), with coloured statistics and branded PDF sheets. Earlier dual-grading/combination and unavailable-PDF descriptions are historical.

Release 0.12 adds [audited working CSV report downloads](RESULT_REPORTS.md). Final-result approval and publication remain pending. Earlier references to unavailable export concern the previous release or final reports.

Administrators open **Results**, choose an examination and inspect its current saved marks. Search by candidate name or examination number; expand a candidate's station marks for details. **Refresh results** requests a new consistent database snapshot. This screen is read-only and does not publish results.

## What is calculated

- Question stations remain automatically marked by the software. For each candidate, the overview sums recorded MCQ scores and the maximum marks for scored questions. It separately shows the full configured Question maximum and scored/expected counts. Unanswered finalized MCQs legitimately score zero; missing automatic records and unstarted questions remain missing, not zero.
- Procedure stations remain examiner checklist assessments. The overview shows each submitted examiner's stored percentage, checklist revision and critical-fail flag. Single marking expects one submission per Procedure station; dual marking expects two. Drafts contribute only to a draft count and missing-submission status; draft entries/comments are not disclosed. The required count comes from the examination marking mode, so absent allocations cannot imply that no assessment is required.
- Dual marks remain separate. Station weights are shown for context but not applied to a combined overall score. A critical checklist flag is highlighted for review, without creating a candidate-level fail decision.
- Legacy text-only Question stations remain ungraded for automatic totals, even if a provisional manual review exists. Their maximum is unavailable. Rest breaks do not contribute marks.

**Marks complete** means marking has opened, at least one assessment station exists, every Procedure station has exactly its required submitted marks, every Question station has an automatic score, and any started candidate attempt has finished. A candidate with Question stations also requires a finished delivery attempt. A Procedure-only candidate can have complete examiner marks without a candidate computer session. Draft examinations, unfinished/cancelled attempts, missing scores and legacy ungraded questions are incomplete. This is evidence completeness, not institutional eligibility or pass/fail approval. Inactive candidate records are visibly identified; attendance decisions remain pending.

## Security and persistence

GET /api/examinations/:id/results-overview requires an active SUPER_ADMIN or EXAM_ADMIN with exam:control permission. Session/role status is rechecked inside the transaction. Examiner/candidate sessions cannot read this administrative overview. The endpoint uses a repeatable-read PostgreSQL transaction across the active enrolment roster, active stations, assessment records, candidate attempts and automatic-score records. It returns no answer keys, student answer text, raw checklist score arrays, private comments or provisional review feedback. It makes no database changes and needs no new migration.

Stored candidate snapshots are used when an attempt exists. Procedure percentages come from immutable submitted calculations, not a recalculation against a newer checklist. Question maxima prefer frozen attempt configuration when available. Both response and candidate records explicitly carry official:false.

There is no overall combined percentage, approved pass mark, dual-marker averaging/moderation decision, withholding/publication workflow, export, attendance certification or final result amendment. Those policies must be configured/approved before publication is implemented. Pagination and large-roster performance testing are pending. This remains a development release, not ready for live examinations.
