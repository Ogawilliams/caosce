# Question answer review - release 0.9

Release 0.10 adds [automatic multiple-choice Question scoring](AUTOMATIC_QUESTIONS.md). New Question setup in the UI uses an answer key; earlier text-response/provisional-review descriptions apply to retained legacy configurations. Procedure checklist marking is unchanged.

Procedure stations continue to use examiner checklists, single/dual allocation, encrypted examiner draft recovery and protected checklist submissions. No question review changes that workflow.

## Staff workflow

Administrators open **Question review**, select the examination and a finalized Question answer. The screen shows the frozen question prompt, student answer and completion/timeout status. Enter a proposed score, provisional maximum score and feedback, then choose **Save provisional review**. Reviews and their history persist in PostgreSQL. Refresh to read the stored entries.

This is a provisional administrative review workspace, not final Question grading. The maximum defaults to 10 as an editable review value; it is not an approved assessment scale. No score feeds official totals, pass/fail, published results, procedure checklist assessments or single/dual moderation. Approved Question marking schemes and reviewer allocations remain future work. This screen is restricted to SUPER_ADMIN and EXAM_ADMIN with exam:control permission; EXAMINER users keep the Procedure checklist workflow. Institution/examination-specific permission scopes remain pending.

Only finalized Question responses with COMPLETED or TIMEOUT outcomes are listed/reviewable. A timed-out blank answer is shown explicitly as having no saved answer; no automatic zero is assigned. Running responses, CANCELLED station outcomes, legacy pre-0.8 response snapshots and Procedure responses are excluded. A Question answer finalized before later cancellation of the overall attempt remains available for provisional review; this does not determine attendance or eligibility for official results. Each save appends an immutable revision with actor and time. Concurrent stale edits return a conflict rather than overwriting a review. Student answers and prompts remain unchanged.

The browser warns before leaving unsaved entries. Unknown saves retain their exact request for **Retry question review save**; retries do not create another revision. Refresh can inspect the latest stored review. Review drafts are not saved offline and pending requests do not survive closing the tab. Wait for server confirmation before leaving.

## API and storage

Migration 007 adds question_reviews and append-only/eligibility triggers; existing migrations and assessment records remain intact. Constraints bind each review to a candidate station, constrain integer scores (0 <= proposed <= maximum <= 1000), bound feedback (3-4000 characters) and enforce revision and actor/operation uniqueness. A database trigger rejects inserts for stations that are not finalized Question responses.

- GET /api/examinations/:id/question-responses returns finalized responses, candidate snapshot, question snapshot and descending review history. Receipt hashes and operation identifiers are omitted.
- POST /api/examinations/:id/attempts/:attemptId/stations/:position/question-review accepts strict {version,operationId,proposedScore,maximumScore,feedback}. Initial version is 0. Version is compared with the latest saved revision.

Both routes require an active administrative session, rechecked and locked in the transaction. Writes enforce the existing trusted-Origin check. An operation advisory lock and candidate-station row lock serialize retries and competing writes. Each accepted review and its audit entry commit together. Audit details omit answer text and feedback. Proposed scores and review history are private to authorized administrators; candidate delivery receives no reviews.

Question banks, approved scales/rubrics, allocated Question markers, independent dual reviews, moderation, finalization/publication, paginated review lists and offline review drafts remain pending. This is not ready for real examinations.
