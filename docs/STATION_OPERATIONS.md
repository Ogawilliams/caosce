# Station operations — release 0.23

The circuit remains exactly six physical stations: Procedure 1/3/5 and Question 2/4/6. Every visit is 600 seconds, the whole circuit is 3,600 seconds, and all movement is forward. Neither recovery nor laptop replacement resets time. One candidate receives one final Procedure grade at each station, drawn from its examiner pool.

## Replace a failed laptop during a team run

In Delivery, open the team's Station laptop pairing section. Enter the backup laptop label and a clear reason, select Replace failed laptop, and confirm the warning. This immediately invalidates the failed browser's station credential and its bound candidate sessions. A new single-use code is displayed once.

On the backup laptop, open the candidate page, pair the station browser using this code, then have the candidate sign in with their existing examination number and private access code. The server returns the candidate's currently scheduled station and original deadline. If the schedule has advanced, follow the current movement instruction; do not attempt to return to an expired station.

Only an authorized administrator can replace a station. The operation requires the current device version, a 10–500 character reason and explicit confirmation. It is limited to an ongoing enforced team within its original one-hour window. The code expires after fifteen minutes or at the original team end, whichever is earlier. Stale requests fail rather than revoking a newer replacement. Issuance and claim are transactionally audited; raw credentials are never stored in those records. A lost issuance response requires refresh and another deliberate replacement.

This recovers server-saved work. An unsynced answer on the failed laptop cannot be recovered from the server; the software does not invent that answer or accept a late client timestamp. Pairing identifies a browser profile, not physical hardware. Invigilator identity checks, trusted LAN HTTPS and managed kiosk/device controls remain necessary.

## Multiple-choice question sets

Configure the first question using the existing station prompt, four choices, correct answer and marks. Select Add another question for each further question. Every additional question has its own prompt, four distinct choices, key and marks. The same editor is available in the reusable Question bank; copied sets remain independent of later bank edits. Staff revision and copy previews include all additional questions.

A station supports up to fifty questions and 1,000 combined marks. The entire set shares the same ten-minute deadline. All questions are visible within that station; there is no backward navigation to an earlier station. Each correct answer earns its configured marks, and blank or incorrect answers earn zero. The result denominator is the sum of all question marks, then the station's configured result weight applies as before. Request bodies remain capped at 256 KiB for authoring; unusually large Unicode sets can reach that byte limit before the question-count limit.

Existing single-question configurations and saved responses retain MCQ_EXACT_V1 scoring. Multi-question responses use a JSON object keyed by Q1 and stable UUIDs, with MCQ_SET_V2 scoring. Unknown question identifiers, malformed responses and invalid choices are rejected. Candidate views remove every answer key, including nested keys. Frozen station snapshots supply the scoring keys, and a database trigger independently verifies the combined score and maximum. Migration 018 adds this verification and the mcq_maximum function; existing snapshots and scores remain unchanged. Migration 019 also rejects automatic-score inserts for historical written snapshots whose key is JSON null; those retain the separate legacy review path.

Candidate choices use the existing encrypted device outbox, autosave and private-code recovery. At zero the question controls disappear locally; server cutoff rules reject expired writes and automatic rotation continues. Reconnection never grants another ten minutes. Whole offline application loading and trusted late-answer attestation are not implemented.

## Live examination monitor

Delivery shows a read-only table refreshing five seconds after each completed request. It lists assigned candidates, team, attempt phase, current physical station from the frozen route, finalized visit count, server deadline and saved access/pairing state. It flags overdue timer processing and shows the time of the last successful refresh. A failed refresh leaves a clear warning that the displayed data is stale.

The endpoint GET /api/examinations/:id/live-monitor requires exam:control. Examiners, candidates and anonymous callers cannot read it. It uses a consistent read-only database transaction, returns no question text, responses, scores, keys or credential hashes, and cannot alter timers or attempts. The table scrolls inside the card on narrow screens.

A valid saved session is not proof that a laptop is currently connected. A pairing mismatch can be normal during supervised hand-off. This is an operational overview, not hardware attestation, attendance certification or a network heartbeat service.

## Outstanding acceptance

Real wired-LAN load and device/kiosk acceptance, trusted HTTPS deployment, least-privilege runtime roles, backup restoration and institutional results approval/publication remain outstanding. The local PostgreSQL bundle lacks pg_dump/pg_restore and these tools were not found on PATH; Docker Desktop's database engine was also unavailable, so no backup restore drill is claimed. See OPERATIONS.md for the required isolated restoration procedure. Do not conduct real examinations based only on local automated checks.
