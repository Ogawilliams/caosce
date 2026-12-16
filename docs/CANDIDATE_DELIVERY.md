> Superseded timing model: release 0.18 enforces six alternating ten-minute stations, one initial Start, automatic fixed-boundary progression, no early Finish and no pause/extension/back-navigation. This document retains older behavior for history; [CIRCUIT_PROTOCOL.md](CIRCUIT_PROTOCOL.md) is authoritative.

# Candidate admission and individual station delivery — release 0.7

Release 0.10 adds [automatic multiple-choice Question scoring](AUTOMATIC_QUESTIONS.md). New Question setup in the UI uses an answer key; earlier text-response/provisional-review descriptions apply to retained legacy configurations. Procedure checklist marking is unchanged.

Current station types and compatibility rules: [STATION_TYPES.md](STATION_TYPES.md). Release 0.8 distinguishes Procedure checklist marking from Question written responses; earlier ASSESSED/rest descriptions below are historical.

This release adds a separate candidate sign-in page, recorded identity/device checks, private access codes, server-timed sequential stations and explicitly saved text responses. It is an implemented delivery slice, not the complete computer-based question-bank, circuit-rotation or grading system.

## Admission and authentication

Staff first open examiner marking using the existing configuration checks. This freezes candidates, checklists and stations. **Delivery** then lets SUPER_ADMIN/EXAM_ADMIN record identity verification, approval under the examination's configured device policy, an approved device reference and a reason. Both confirmations are mandatory. The policy sent by the client must match the server's current examination policy. These are staff attestations, not biometric verification, device enrollment or hardware proof. Photographs, device attestation and formal attendance remain pending.

Admission generates a random 192-bit private code and stores only its salted scrypt hash. The plaintext is returned once to the issuing staff screen; it is not included in audit details, URLs or subsequent reads. Candidates use the examination UUID/link, assigned examination number and private code. There is no public candidate roster or public examination selector. Treat the code as a credential, deliver it privately, and keep it out of screenshots/support logs. Reissuing after a fresh identity/device confirmation rotates the code, clears that candidate's sign-in failure counter, invalidates all existing candidate sessions and continues the same attempt/timer. A finished/cancelled attempt cannot be reopened by reissue. An issuance with an unconfirmed response requires status refresh and an explicit replacement; the secret is not recoverable from a receipt.

Candidate sessions use a separate opaque random token, stored as a SHA-256 hash. The HttpOnly, SameSite=Strict cookie is scoped to `/api/candidate`; HTTPS uses Secure. Staff sessions cannot authenticate the candidate endpoints, and candidate cookies cannot authenticate staff/examiner routes. Only one candidate session per examination/candidate exists; signing in again replaces the old session. Session and admission expiry, current admission, active candidate/enrolment and frozen/open examination status are checked by the server. Five invalid sign-ins in fifteen minutes lock that examination-number combination temporarily, using a serialized PostgreSQL counter and generic error. Cross-account/IP/global rate limits and institutional security acceptance remain pending.

Revoking admission invalidates access immediately and deletes sessions. It does not pause a running timer or delete response history. Staff can separately pause or cancel the attempt. Signing out and closing a browser do not pause time. Code expiry also does not erase or restart an attempt.

## Configurable defaults

| Setting | Default | Scope |
|---|---|---|
| `CANDIDATE_SESSION_LIMIT` | 25, configurable 1–5000 | Concurrent unexpired eligible candidate sessions per examination; enforced at login under an exclusive examination lock |
| `CANDIDATE_ACCESS_HOURS` | 8, configurable 1–24 | Private-code lifetime from issue/reissue |
| Session lifetime | At most eight hours and no later than admission expiry | New login replaces the prior session |
| Device policy | Existing per-examination MANAGED_ONLY / INVIGILATOR_APPROVED | Staff records approval under the configured policy; automatic enforcement pending |
| Navigation policy | Existing SEQUENTIAL / FREE_WITHIN_STATION | Stations run in their saved sequence; question-level free navigation has no effect until question delivery exists |

These are reversible operational defaults, not a verified load-capacity claim or a permanent managed-device decision. Invalid environment values fail API startup. Completed candidates still consume a session slot until sign-out, replacement, revocation or expiry. A process configuration change governs subsequent logins; it does not automatically evict already issued sessions. Candidate registration capacity remains a separate examination setting. The required 25-examiner target and agreed candidate delivery load profile are not yet load-tested.

## Attempts, snapshots and time

The first successful candidate login creates one durable attempt per examination/candidate and immutable snapshots of the candidate identity and every active station revision in order. Station snapshots include code, name, configured duration, type and candidate instructions only. Examiner instructions, checklists, criterion labels, other candidates and future station instructions are never sent to the candidate. Current station instructions are withheld until its timer starts. Composite database foreign keys ensure stations, revisions and attempts belong to the same examination.

Phases are READY, RUNNING, PAUSED, FINISHED and CANCELLED. Starting a READY station sets a PostgreSQL-server-derived deadline. A candidate may explicitly save an assessed station's text response (maximum 8,000 characters) or finalize it early, then explicitly start the next station. Unused time does not transfer. REST stations accept no responses and cannot be ended early; they advance when their server deadline expires. The interface displays an approximate countdown from the last server reading using elapsed browser performance time and polls every five seconds. Client wall-clock changes cannot grant additional server time. Staff must keep the database host's clock synchronized and monitor clock corrections; clock-skew/disaster procedures are not yet verified.

Requests lock the attempt before reading `clock_timestamp()`. After the server deadline, a save/finish/start cannot accept late text or start the next station implicitly. The timeout transaction finalizes only previously saved text, records TIMEOUT with the actual deadline as finished_at and a separate audit materialization timestamp, advances to READY/FINISHED and commits before returning the conflict response. Candidate status reads and staff delivery refresh also materialize expired stations. There is no timer worker: time limits remain enforceable without polling because every write rechecks the persisted deadline. Database/API restarts retain RUNNING deadlines and PAUSED remaining milliseconds; deadlines continue through an API outage. Crash/recovery and clock-adjustment drills remain pending beyond database-backed tests.

PAUSE captures remaining milliseconds under the attempt lock; RESUME builds a new deadline from that remaining amount. EXTEND adds 1–3,600 seconds to RUNNING/PAUSED time, with at most 24 hours remaining. Already expired stations cannot be retroactively extended: the timeout is committed and staff must refresh. CANCEL ends the entire attempt, finalizes the current station as CANCELLED, revokes access and retains history. Every control requires a reason, version and operation UUID; the staff interface asks for explicit confirmation. Audit records retain before/after phase, deadline and remaining time plus the server application timestamp. Reset/restart, reassignment, global pauses, scheduled starts and coordinated circuit rotations are not implemented.

Marking PAUSE/RESUME still affects examiner writes only and does not silently stop candidate clocks. Candidate delivery works with frozen examinations in ACTIVE/PAUSED marking status. Marking CLOSE now refuses any started attempt not FINISHED/CANCELLED, in addition to the existing required examiner submissions. Issued candidates who have never logged in have no attempt yet. Cancellation does not remove expected examiner assessments or declare a candidate absent; attendance/withholding policy remains future work.

## Responses, retries and authorization

Candidate actions require optimistic attempt versions and operation UUIDs. Identical retries replay the original receipt; reusing the UUID for a changed request conflicts. This protects response saves and station finalization after a response is lost. Staff timer controls have separate actor-scoped receipts, so an unconfirmed extension can be retried without adding time twice. Authentication/assignment/examination checks run before receipt replay. The caller refreshes current state after an acknowledgement; a receipt is not a new timer reading. Closing the examination/revoking a candidate prevents further candidate receipt access.

Responses, attempt transitions, receipts and append-only audit events commit in one database transaction. Audit details contain identity IDs, action/position/version and response length, not response text or private codes. Immutable database triggers reject deletion of attempt history, changes to frozen identities/configuration, and changes to finished station responses or terminal attempts. Application-runtime roles must not own/disable those triggers. Responses remain separate from examiner scores: there is no question-bank answer model, examiner review of these written responses, automatic grading or final-result aggregation in this release.

On an unconfirmed candidate action, fields lock until the candidate explicitly retries the original request or refreshes server status. The tab keeps unsent text during a connection problem and warns before navigation. A station change retains an unsaved previous-station copy in page memory for review, without accepting it after expiry. Candidate responses do not yet use the examiner's encrypted offline vault or autosave; closing/reloading during an outage can lose text not confirmed by the server. Candidate offline recovery remains required before real deployment.

## API

All mutations require the configured exact Origin; responses are no-store.

| Endpoint | Access and purpose |
|---|---|
| `GET /api/examinations/:id/delivery` | Staff overview, admission versions/expiry, attempt versions/phases; commits expired-station transitions |
| `POST /api/examinations/:id/candidates/:candidateId/admission` | Staff; version (zero initially), identityVerified=true, deviceApproved=true, matching devicePolicy, deviceReference, reason; returns private code once |
| `POST /api/examinations/:id/candidates/:candidateId/admission/revoke` | Staff; version and reason; revokes sessions/access |
| `POST /api/candidate/login` | Examination UUID, assigned number and private code; issues separate cookie |
| `POST /api/candidate/logout` | Clears/deletes the caller's candidate session; does not pause |
| `GET /api/candidate/attempt` | Own authenticated current attempt/station/response and authoritative time reading |
| `POST /api/candidate/attempt/action` | Own version and UUID; START, SAVE or FINISH; SAVE/FINISH include response |
| `POST /api/examinations/:id/attempts/:attemptId/control` | Staff; version, UUID, reason; PAUSE/RESUME/EXTEND/CANCEL, EXTEND includes seconds |

Migration 005 must be applied before starting release 0.7. Runtime requires SELECT/INSERT/UPDATE on candidate_admissions, candidate_attempts and candidate_station_attempts; SELECT/INSERT/DELETE on candidate_sessions; SELECT/INSERT on candidate_operations; plus existing identity/roster/station/audit grants. Do not grant attempt-history DELETE, receipt/audit UPDATE/DELETE, DDL, trigger disabling or superuser rights. Grant the UPDATE privileges needed by row locking on referenced identity/roster rows according to the deployed least-privilege role design; that deployment still requires validation.

See VERIFICATION.md for actual test/build evidence and READINESS.md for outstanding production requirements.
