# Production readiness: NOT READY

**Current distribution:** a Windows practice setup package with guided first installation and a combined start window is available. Installer parsing, configuration validation, occupied-port protection and Compose configuration checks passed. Full installation has not been exercised because the local Docker Desktop engine is stopped, and clean-PC acceptance remains pending. See [Windows installation and remaining work](INSTALL_ON_WINDOWS.md). Browser pairing is temporarily disabled in the running preview as requested; candidate entry uses matric number.

**Core protocol correction:** exactly six alternating stations, ten minutes each, sixty minutes total. See [CIRCUIT_PROTOCOL.md](CIRCUIT_PROTOCOL.md) for enforced rules, the audit and remaining kiosk/offline/physical-team blockers. Earlier variable-station, pause and extension descriptions are superseded.

Current development release: 0.26.0. Historical verification is preserved in [VERIFICATION.md](VERIFICATION.md). Earlier documents describing dual examiner grading are superseded by the user-clarified examiner-pool model: many examiners may serve a Procedure station, but a student receives one final grading per station. Historical descriptions of missing Question banks, PDF reports and overall percentage calculations describe older releases.

## Implemented and locally tested

- Guided examination-to-station setup, minimal station shells, separate Question/checklist configuration and frozen station maximum marks. See [station setup workflow](STATION_SETUP_WORKFLOW.md).

- Manual multi-candidate selection with atomic enrolment and exact retries, explicit eligibility/locked-roster guidance, and examiner preparation directly in Procedure station configuration. See [assignment workflows](ASSIGNMENT_WORKFLOWS.md).

- Supervised live laptop replacement, multiple-choice question sets, combined automatic scores and a read-only examination monitor. See [station operations](STATION_OPERATIONS.md).

- Paired station-browser enforcement for new teams, one-use codes, version-bound candidate sessions and supervised sign-out/re-login hand-off without fresh time. Existing plans remain logical until explicitly configured while draft. Supervised mid-run replacement preserves all original deadlines. Hardware attestation remains pending. See [station pairing](STATION_PAIRING.md).

- Candidate station movement guidance from frozen routes: physical current/next positions, a non-clickable six-visit route and expired question hiding. It does not establish laptop pairing or physical occupancy. See [movement guidance](STATION_MOVEMENT.md).

- Coordinated logical team starts: six signed-in Ready candidates, planned starting offsets, one server start/deadline, atomic auditing and exact retry receipts. Paired candidate browsers and supervised hand-off are available; hardware attestation and examiner occupancy remain pending. See [team starts](TEAM_STARTS.md).

- Saved administrative team rotation plans with six candidate starting positions, conflict/version checks, archive/history and a six-round schedule. Coordinated logical starts and configurable paired candidate browsers are now available; hardware attestation remains pending. See [team plans](TEAM_PLANS.md).

- Repeatable 25-examiner API/PostgreSQL concurrency verification covering autosaves, receipt retries, private drafts and one final grading per student/station. This is a local burst test, not a wired-LAN capacity certification. See [concurrent examiner verification](EXAMINER_CONCURRENCY.md).

- Candidate encrypted device drafts/outbox with private-code re-authentication after reload, same-station/deadline recovery checks and safe receipt replay. See [candidate recovery](CANDIDATE_RECOVERY.md).

- Bulk candidate examination assignments with CSV preview, eligibility/reserved-number/capacity checks, atomic auditing and durable retry receipts. See [assignment import](ENROLMENT_IMPORT.md).

- Full-register, server-paginated candidate search with programme/status/session filters and paginated examination-eligible assignment search. See [candidate search](CANDIDATE_SEARCH.md).

- Next.js/NestJS/TypeScript with PostgreSQL migrations, authentication, revocable sessions, administrative permissions and transactional audit records.
- Nursing/Midwifery examinations, configurable candidate capacity/device/navigation policies, candidate and examiner registration, versioned edits and draft examination assignments.
- Bulk candidate CSV registration with preview, row validation, atomic commit, durable retry receipts and duplicate protection. See [candidate import](CANDIDATE_IMPORT.md).
- Separate station creation and configuration, Procedure checklist authoring, binary/rating/critical criteria, examiner pools, immutable station revisions and readiness checks.
- Controlled marking open/pause/resume/close, private examiner drafts, immutable single final submissions, retry protection and completion counts.
- Password-encrypted manual recovery and opt-in encrypted device drafts with foreground sync and local cross-tab conflict checks.
- Candidate admission, private access codes, revocable candidate sessions, fixed server deadlines and audited cancellation. Pause, extension and restart actions are rejected for the six-station circuit.
- Automatic four-choice Question marking, including multiple questions per ten-minute station, with frozen private keys; legacy written responses retain provisional administrator review.
- Reusable administrative MCQ Question bank, search, immutable revisions, archival and independent copies into draft examinations.
- Working Results overview, station-weighted totals with a default 50% pass threshold, coloured statistics, audited CSV exports and institution-branded PDF sheets.

## Remaining implementation work

- Bulk examiner registration, photographs and formal attendance.
- Account/password recovery, broader administrative permission scopes and institutional account lifecycle acceptance.
- Reusable Procedure checklist bank and further operational supervision. Coordinated six-station starts and rotations are implemented; attempt restarts and time extensions are deliberately prohibited.
- Offline application loading and complete offline station delivery/submission; approved device policy enforcement, idle key expiry, background queue and assisted conflict resolution. Candidate encrypted current-device autosave/recovery is implemented with the limits in CANDIDATE_RECOVERY.md.
- Additional answer formats, bank import/export and question approval workflows.
- Result approval/publication/withholding, audited amendments and any institution-approved viva/project weighting rules. Historical duplicate Procedure marks remain pending for explicit resolution, not automatic averaging.
- Operational alerts, trusted connection telemetry and spreadsheet result exports. A read-only five-second monitoring panel is implemented; saved sessions do not prove laptop connectivity.

## Required operational acceptance

- Agree and exercise candidate concurrency; extend the local 25-examiner burst check to realistic sustained workloads on the actual wired centre hardware.
- Confirm candidate identity, attendance, device/navigation policy and offline key lifecycle with the institution.
- Exercise HTTPS deployment, least-privilege database/service roles, security review and dependency remediation.
- Perform backup restoration, retention and disaster-recovery drills.
- Complete broader accessibility, browser/device, end-to-end operational and institutional acceptance tests; finish staff manuals.

Stored defaults remain configurable; untested capacity is not certified. Local tests and optimized builds are evidence for their covered workflows, not a production-readiness claim. No deployment or result publication has been performed.
