Warning: truncated output (original token count: 3215)
Total output lines: 133

# CAOSCE

Windows practice package: extract the complete archive, read **READ ME FIRST.txt**, then use **Install CAOSCE.cmd** and **Start CAOSCE.cmd**. Node.js 24+ and running Docker Desktop are prerequisites. [Installation instructions and remaining acceptance work](docs/INSTALL_ON_WINDOWS.md). This is not yet a self-contained or clean-PC-verified installer.

New to the screens? Read the [plain-language starting guide](docs/START_HERE.md).

**Protocol correction (0.18):** exactly 6 alternating stations (Procedure 1/3/5; Question 2/4/6), 600 seconds each, 60 minutes total; automatic fixed-deadline progression and no early finish/back-navigation. [Audit, wired-LAN target and remaining operational blockers](docs/CIRCUIT_PROTOCOL.md).

Nursing and Midwifery examination management. This repository contains foundation, registration, station setup, examiner assessment and candidate station-delivery workflows, not a production-ready examination platform.

## Implemented

- A shared navy/blue interface across staff and candidate screens, local Inter typography, consistent cards/controls, icon navigation and responsive mobile layouts. See [interface style](docs/INTERFACE_STYLE.md).

- Automatic exam-to-station setup, minimal type/name/code creation, separate marking configuration, configurable Procedure maxima and live calculated Question totals. See [station setup workflow](docs/STATION_SETUP_WORKFLOW.md).

- Search and select multiple candidates for atomic examination enrolment, with per-candidate examination numbers and safe retry. Station configuration now includes the examination-level examiner prerequisite before Procedure allocation. See [assignment workflows](docs/ASSIGNMENT_WORKFLOWS.md).

- Supervised backup-laptop replacement without extra time, multi-question CBT stations with combined automatic scoring, and a read-only live monitoring panel. See [station operations](docs/STATION_OPERATIONS.md).

- Encrypted candidate answer/outbox recovery on the current device, private-code unlock after reload and server-authoritative deadline/conflict checks. See [candidate recovery](docs/CANDIDATE_RECOVERY.md).

- Bulk candidate examination assignments with whole-file validation, capacity protection and safe retry receipts. See [assignment import](docs/ENROLMENT_IMPORT.md).

- Full-register candidate search and paging, programme/status/session filters, and paginated eligible candidate selection for examination assignments. See [candidate search](docs/CANDIDATE_SEARCH.md).

- Bulk candidate CSV registration with whole-file preview, row errors, duplicate protection, atomic auditing and retry receipts. See [candidate import](docs/CANDIDATE_IMPORT.md).

- Separate station creation and Station configuration: create a draft Procedure station first, then add checklist items and assign examiners before opening marking.

- Reusable staff-only MCQ Question bank with search, archive/reactivate, immutable revision history and protected co…1715 tokens truncated…evice saving, unlock/restore, reconnect sync, competing tabs, stale server versions and explicit-only submission retries, as well as manual recovery files and earlier setup/marking workflows. `CAOSCE_API_ORIGIN` configures Next.js's server-side API destination (defaults to loopback port 3001). `CAOSCE_BUILD_DIR` can isolate a build from a running development server, for example `.next-buildcheck`. Neither setting is a browser-exposed secret.

For a plain-language walkthrough, see [the user guide](docs/USER_GUIDE.md). For endpoint and data rules, see [registration](docs/REGISTRATION.md), [stations/checklists](docs/STATIONS.md) and [assessments/marking controls](docs/ASSESSMENTS.md). Saved submissions are individual unpublished assessments; final overall results, moderation, question-bank delivery/circuit rotations, candidate offline recovery and full offline app loading and background synchronization remain pending. Opt-in device autosave and foreground draft sync are available; see [automatic drafts](docs/AUTOMATIC_DRAFTS.md). Manual encrypted recovery files are available; see [draft recovery](docs/DRAFT_RECOVERY.md).

See [architecture](docs/ARCHITECTURE.md), [operations](docs/OPERATIONS.md), [readiness](docs/READINESS.md), and [verification record](docs/VERIFICATION.md).

Release 0.7 adds [candidate admission and individual station delivery](docs/CANDIDATE_DELIVERY.md). Staff use Delivery after opening marking; candidates use `/candidate` with the provided examination link/number and private code. Apply migration 005 before starting the API. Candidate responses still require explicit online saves and are not integrated with examiner grading yet.

If Windows returns EPERM during Next.js static page generation, the verified optional workaround is `$env:CAOSCE_SINGLE_WORKER_BUILD = "true"` before `npm run build`. It uses Next.js experimental single-worker/static-generation settings only when requested; normal parallelism remains the default. The application behavior and all compile/type/static-generation checks are retained. See VERIFICATION.md for the observed limitation.

Concurrent examiner verification: `npm run test:concurrency` runs a real isolated-PostgreSQL check with 25 examiner sessions. See [workload and limits](docs/EXAMINER_CONCURRENCY.md).

Release 0.19 adds [saved team rotation planning](docs/TEAM_PLANS.md) in Delivery. Team execution and station laptop pairing remain pending.

Release 0.20 adds [coordinated logical team starts](docs/TEAM_STARTS.md), shared absolute deadlines and planned starting offsets. Physical laptop pairing and hand-off remain pending.

Release 0.21 adds [candidate station movement guidance](docs/STATION_MOVEMENT.md) and hides expired question content. Physical laptop pairing remains pending.

Release 0.22 adds [paired station browsers and supervised candidate hand-off](docs/STATION_PAIRING.md). Mid-run device replacement, hardware attestation and complete offline operation remain pending.

