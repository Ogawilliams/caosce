# CAOSCE

Windows practice package: install Node.js 24+ and Docker Desktop, extract the complete archive, then double-click **Start CAOSCE.cmd**. First start installs dependencies, prepares the database and creates the administrator account; follow the prompts on screen. Later starts launch directly. No terminal commands are required. Internet is needed for first setup. [Installation instructions and remaining acceptance work](docs/INSTALL_ON_WINDOWS.md). This is not yet a self-contained or clean-PC-verified installer.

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

- Reusable staff-only MCQ Question bank with search, archive/reactivate, immutable revision history and protected copies into draft Question stations. See [Question bank](docs/QUESTION_BANK.md).


- Blue/green/red result statistics, station-weighted 50% pass calculations, institution-branded horizontal PDF result sheets and examiner pools with one final Procedure grading per student/station. See [result sheets and clarified grading rules](docs/RESULT_SHEETS.md).

- Audited working-results CSV summary and station-mark downloads, preserving separate examiner marks, missing/zero distinctions and private answer keys. See [reports](docs/RESULT_REPORTS.md).

- Administrative working Results overview with automatic Question totals, separate Procedure examiner submissions, missing-score counts, critical checklist flags and candidate search. Working pass/fail calculations are available; formal approval and publication remain pending. See [working results](docs/RESULTS_OVERVIEW.md).

- Automatic multiple-choice Question scoring with private frozen answer keys, candidate radio choices, immutable finish/timeout scores and staff results. See [automatic Question marking](docs/AUTOMATIC_QUESTIONS.md).

- Administrator review of finalized Question answers with provisional scores/feedback, immutable history, concurrent-edit protection and safe request retries. See [Question review](docs/QUESTION_REVIEWS.md).

- Next.js/TypeScript responsive staff login and examination register.
- NestJS/TypeScript API with PostgreSQL persistence; no mock database.
- Salted scrypt password hashing; random opaque sessions, stored as SHA-256 hashes, HttpOnly/SameSite cookies, eight-hour expiry, logout revocation and disabled-account checks.
- Role permissions enforced by the API: super administrators and examination administrators can create/list examination drafts; only super administrators can read audit records. Examiner/candidate roles cannot access the examination management register.
- Account-level login throttling: five failures in fifteen minutes, serialized in PostgreSQL. Candidate login requires verified admission and examination assignment.
- Nursing/Midwifery examination drafts with the legacy marking-mode field; current Procedure scoring permits only one final grade per candidate/station, academic session validation and configurable operational policies.
- Candidate registration, search/filtering, version-checked editing and active/inactive status.
- Examiner registration with hashed credentials, account disabling/reactivation and session revocation.
- Candidate and examiner assignments to draft examinations, examination numbers, programme/session matching and transactionally enforced roster capacity.
- Assigned-examination dashboard for examiners without administrative record access.
- Procedure stations with weighted binary/rating examiner checklists, critical-fail thresholds and immutable configuration history.
- Question stations with a written prompt and persistent candidate answers, separated from procedure checklist scoring. See [station types](docs/STATION_TYPES.md). Legacy rest breaks are preserved.
- Examiner pools, assigned-station instructions, configuration checks and unofficial scoring previews; one final Procedure grade per student/station.
- Administrator marking open/pause/resume/close controls with setup freezing and completion checks.
- Opt-in encrypted IndexedDB drafts with automatic device saving, password unlock after refresh, draft sync on reconnect, cross-tab conflict detection and explicit submission.
- Password-encrypted recovery file download during connection loss, same-account online restore and preserved pending-request receipts (manual, no offline app reload or autosave).
- Private examiner draft saves, protected submissions, immutable checklist/candidate snapshots, version checks and idempotent request receipts.
- Recorded candidate identity/device checks, private hashed access codes, separate candidate sessions and configurable admission/session limits.
- Candidate station instructions and saved text responses, server-authoritative deadlines, fixed six-station progression and audited cancellation; pause, extension and restart requests are rejected, immutable finalized responses and idempotent retries.
- Versioned, checksum-verified, transactionally applied migrations with advisory locking; atomic examination/audit writes; database trigger preventing audit updates/deletes.

## Developer setup (PowerShell, Node 24, Docker Desktop)

Run commands from this folder. Start Docker Desktop first.

```powershell
npm.cmd ci
Copy-Item .env.example .env
$env:POSTGRES_PASSWORD = 'choose-a-long-unique-local-password'
docker compose up -d db
```

Edit `.env` so DATABASE_URL contains that password (URL-encode special characters). Load configuration for migrations and bootstrap:

```powershell
node --env-file=.env --import tsx scripts/migrate.ts
$env:ADMIN_USERNAME = 'school-admin'
$env:ADMIN_PASSWORD = 'choose-a-unique-password-at-least-14-characters'
node --env-file=.env --import tsx scripts/create-admin.ts
Remove-Item Env:ADMIN_PASSWORD
npm.cmd run dev:api
```

In a second terminal in this folder:

```powershell
npm.cmd run dev:web
```

Open http://localhost:3000. No default accounts or sample results are created. Credentials in these instructions are illustrative; choose your own. API binds to loopback, and Next.js forwards same-origin `/api` calls to it. There is no public API CORS allowance. Mutation requests require the exact configured APP_ORIGIN.

## Verification

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
npm.cmd run test:postgres
```

`npm test` skips PostgreSQL integration tests unless TEST_DATABASE_URL is set. The final command creates a temporary real PostgreSQL 17 cluster using a development-only binary package, runs the database tests, then stops it. It requests a free port from the operating system and retains the stopped test cluster under the ignored work/ folder for inspection. Do not point tests at a real school database: they insert test accounts and temporarily install an audit-failure trigger. Tests run serially to keep that failure-injection test isolated. Alternatively set TEST_DATABASE_URL to a dedicated disposable PostgreSQL database and run `npm test`.

To include the real-browser workflow test on Windows (requires installed Google Chrome):

```powershell
$env:RUN_BROWSER_TESTS = '1'
npm.cmd run test:postgres
Remove-Item Env:RUN_BROWSER_TESTS
```

On Linux, install Playwright Chromium first (`npx playwright install --with-deps chromium`). The browser test uses isolated ports 3100/3101 and a separate Next.js cache, and writes synthetic-data screenshots to `../caosce-registration.png`, `../caosce-stations.png`, `../caosce-marking.png`, `../caosce-recovery.png` and `../caosce-automatic-drafts.png`. It verifies outage device saving, unlock/restore, reconnect sync, competing tabs, stale server versions and explicit-only submission retries, as well as manual recovery files and earlier setup/marking workflows. `CAOSCE_API_ORIGIN` configures Next.js's server-side API destination (defaults to loopback port 3001). `CAOSCE_BUILD_DIR` can isolate a build from a running development server, for example `.next-buildcheck`. Neither setting is a browser-exposed secret.

For a plain-language walkthrough, see [the user guide](docs/USER_GUIDE.md). For endpoint and data rules, see [registration](docs/REGISTRATION.md), [stations/checklists](docs/STATIONS.md) and [assessments/marking controls](docs/ASSESSMENTS.md). Saved submissions are individual unpublished assessments; final overall results, moderation, question-bank delivery/circuit rotations, candidate offline recovery and full offline app loading and background synchronization remain pending. Opt-in device autosave and foreground draft sync are available; see [automatic drafts](docs/AUTOMATIC_DRAFTS.md). Manual encrypted recovery files are available; see [draft recovery](docs/DRAFT_RECOVERY.md).

See [architecture](docs/ARCHITECTURE.md), [operations](docs/OPERATIONS.md), [readiness](docs/READINESS.md), and [verification record](docs/VERIFICATION.md).

Release 0.7 adds [candidate admission and individual station delivery](docs/CANDIDATE_DELIVERY.md). Staff use Delivery after opening marking; candidates use `/candidate` with the provided examination link/number and private code. Apply migration 005 before starting the API. Candidate responses still require explicit online saves and are not integrated with examiner grading yet.

If Windows returns EPERM during Next.js static page generation, the verified optional workaround is `$env:CAOSCE_SINGLE_WORKER_BUILD = "true"` before `npm run build`. It uses Next.js experimental single-worker/static-generation settings only when requested; normal parallelism remains the default. The application behavior and all compile/type/static-generation checks are retained. See VERIFICATION.md for the observed limitation.

Concurrent examiner verification: `npm run test:concurrency` runs a real isolated-PostgreSQL check with 25 examiner sessions. See [workload and limits](docs/EXAMINER_CONCURRENCY.md).

Release 0.19 adds [saved team rotation planning](docs/TEAM_PLANS.md) in Delivery. Team execution and station laptop pairing remain pending.

Release 0.20 adds [coordinated logical team starts](docs/TEAM_STARTS.md), shared absolute deadlines and planned starting offsets. Physical laptop pairing and hand-off remain pending.

Release 0.21 adds [candidate station movement guidance](docs/STATION_MOVEMENT.md) and hides expired question content. Physical laptop pairing remains pending.

Release 0.22 adds [paired station browsers and supervised candidate hand-off](docs/STATION_PAIRING.md). Mid-run device replacement, hardware attestation and complete offline operation remain pending.

