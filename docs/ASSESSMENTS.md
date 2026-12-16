# Examiner assessments and marking controls — release 0.4

Release 0.13 adopts the user-clarified [examiner-pool, one-final-grading model and weighted 50% result rules](RESULT_SHEETS.md), with coloured statistics and branded PDF sheets. Earlier dual-grading/combination and unavailable-PDF descriptions are historical.

Current station types and compatibility rules: [STATION_TYPES.md](STATION_TYPES.md). Release 0.8 distinguishes Procedure checklist marking from Question written responses; earlier ASSESSED/rest descriptions below are historical.

Migration 004 adds assessment records, immutable submission/snapshot protection, idempotency receipts and marking metadata. Existing migrations are unchanged. This release supports examiner marking only; computer-based candidate delivery, authoritative timers, offline drafts, moderation, final result approval and publication remain pending.

## Administrator controls

Both administrator roles have `exam:control`. `GET /api/examinations/:id/marking` returns station completion counts and examination status, not another examiner's scores. Counts refresh explicitly; real-time monitoring is not implemented.

`POST /api/examinations/:id/marking/control` accepts `{version,operationId,action,reason,allowComments?}`. The reason is required, 3–1000 characters. Operations have unique UUIDs, expected examination versions and audit events.

| Action | Required state | Result |
|---|---|---|
| OPEN | Unopened DRAFT | ACTIVE, marking_opened_at recorded; setup freezes |
| PAUSE | ACTIVE with marking opened | PAUSED; new draft writes/submissions blocked |
| RESUME | PAUSED with marking opened | ACTIVE |
| CLOSE | ACTIVE/PAUSED, every expected assessment submitted | COMPLETED; marking cannot reopen in this release |

Opening validates active candidates, matching programme/session, capacity, at least one assessed station, a saved valid checklist, nonblank candidate/examiner instructions for assessed stations, and the exact configured number of eligible examiners per station. The optional comment policy defaults to enabled and freezes on opening. Other actions cannot change it. Existing station/candidate/assignment guards freeze setup outside DRAFT.

In this release ACTIVE/PAUSED/COMPLETED describe the marking lifecycle. They do not enable candidate examination access or timers. The API and UI continue to identify candidate delivery as unavailable. Completion does not approve or publish results. Closing has no force option: absence handling, examiner substitution, exceptional incomplete closure, controlled reopening and score amendments require future audited workflows.

Expected assessments are the cross-product of each active assessed station's allocated examiners and the examination's enrolled candidates. No circuit/group-specific candidate access exists yet. Disabling an examiner revokes their access but does not remove their expected assessments. Restore the account if appropriate; operational replacement/recovery workflows remain a deployment blocker.

## Examiner access and draft saves

Examiner-only routes require a valid active-account session, an active assessed station, both active examiner assignment relationships and an active enrolled candidate. Each query scopes assessment data to the authenticated examiner. Administrative accounts cannot use examiner endpoints to impersonate an examiner. Candidates and unallocated examiners are denied.

| Method/path | Purpose |
|---|---|
| GET /api/examiner/stations/:id/candidates | Minimal assigned roster and the caller's own assessment statuses |
| GET /api/examiner/stations/:id/candidates/:candidateId/assessment | Own saved draft/submission and checklist/candidate context |
| PUT /api/examiner/stations/:id/candidates/:candidateId/assessment | Save own partial draft while marking is open |
| POST /api/examiner/stations/:id/candidates/:candidateId/assessment/submit | Submit a complete checklist while marking is open |

Write body: `{version,stationVersion,operationId,scores:[{criterionId,score}],comment}`. Version zero means no prior assessment; later saves require its current version. Partial drafts, including an empty score list, are allowed. IDs must belong to the checklist; scores must be distinct whole numbers in range. Comments are limited to 2000 characters and rejected if the examination disallows them. The API generates assessment identity and status; client role, examiner, status, snapshots or calculation fields are rejected.

Each examiner/station/candidate combination has one record. First save freezes the complete station revision and candidate details in that record. Foreign keys tie the station, examination, enrolment, examiner and immutable revision together. Later draft writes cannot change identity/snapshots. Draft saves and submission each increment the assessment version, append an audit event and commit a response receipt atomically. A failure writing the audit/receipt rolls back the assessment mutation.

## Concurrency and retry semantics

Assessment writes take a shared lock on the examination; pause/close controls take an exclusive lock. Controls therefore serialize against commits, while different examiner writes can proceed concurrently. Active-user row checks serialize against account disabling. Transaction-scoped advisory locks serialize the logical assessment and actor/operation key, including the first-save race. Stale versions return 409 rather than overwriting another tab's work.

Idempotency receipts are scoped to the actor and request hash. Retrying the identical operation returns its original response without another assessment, version increment or audit event. Reusing an operation ID for changed content returns 409. Current authorization is checked before receipt lookup. A committed request may be replayed while paused/closed, because replay does not write; new operations remain blocked. An old receipt can describe an older revision, so reload the saved assessment to see the latest state.

The browser retains an uncertain request in memory, disables edits and offers **Retry last assessment request** with the same operation/body. A successful reload retrieves authoritative saved data. Confirmed draft saves survive browser refresh; unsaved edits and pending requests live only in that tab. Changing candidate/station, signing out or closing/refreshing a dirty tab prompts before discarding where the browser permits it. No plaintext credentials or assessment drafts are added to localStorage/IndexedDB. There is no automatic save or secure offline storage in this release.

## Submission integrity and calculation

Submission requires every criterion. The shared server engine uses exact rational weighted scoring, half-up rounding to 0.01%, and independent configured critical-fail flags. The record stores `WEIGHTED_CHECKLIST_V1`, a station percentage and `published:false`. It is an unpublished assessment, not an overall pass/fail result. Dual examiners submit independently and cannot read the other examiner's draft, submission or percentage. No averaging or moderation rule is invented.

A PostgreSQL trigger rejects all UPDATE/DELETE operations on submitted assessments. It also prevents draft identity/snapshot changes and enforces version increments. Assessment deletion is denied. Receipt records are append-only. Database owners/infrastructure administrators remain outside those protections; least-privilege runtime roles and operational audit review are still required before deployment.

Runtime grants additionally need SELECT/INSERT/UPDATE (not DELETE) on assessments, and SELECT/INSERT only on marking_operations. Do not grant trigger disabling, TRUNCATE or migration-owner powers. Receipt responses contain confidential own-assessment context; retain/protect them like assessment data. Receipt pruning and institutional retention policy remain pending.

## Remaining scope

Candidate identity/admission, CBT delivery, station timing/circuits, secure offline drafts, autosave, amendments, moderation, viva/project weighting, official overall results, approval/publication, exports, backups/restore, full security/accessibility review and 25-examiner load verification are not complete. The local preview must not be used for real high-stakes examinations.


Release 0.5 adds manual encrypted recovery files; see [DRAFT_RECOVERY.md](DRAFT_RECOVERY.md). Earlier descriptions of tab-only unsent work apply unless the examiner explicitly downloads a recovery copy. No automatic offline persistence or synchronization is implemented.

Release 0.6 adds client-side encrypted device autosave and foreground draft sync; see [AUTOMATIC_DRAFTS.md](AUTOMATIC_DRAFTS.md) for key lifecycle, version/conflict behavior, storage failures, password/retention limits and operating steps. There are no new endpoints or PostgreSQL migrations. Existing server authorization and immutable-submission rules still apply.

Release 0.7 adds separate candidate station delivery and clocks; see CANDIDATE_DELIVERY.md. Existing marking pause/resume remains examiner-only. Marking closure now also requires every started candidate attempt to be FINISHED or CANCELLED. Candidate written responses are not examiner marks and are not yet exposed in the marking review UI.
