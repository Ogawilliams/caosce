> Release 0.18 operational correction: target a wired Ethernet LAN and one central server, not a Wi-Fi-only setup. Six station laptops per team; centre inventory at least 24 laptops plus backups as requested. Managed kiosk mode and trusted LAN HTTPS are required for operational testing. See [CIRCUIT_PROTOCOL.md](CIRCUIT_PROTOCOL.md) before running examinations.

# Operations — development foundation

This is a local development setup. Do not conduct real examinations with this release.

## Database and migrations

`db/001_foundation.sql` is immutable after application; add numbered SQL migrations for later changes. The migrator checks hashes and uses a PostgreSQL transaction/advisory lock to avoid concurrent migration races. Back up before schema changes. Existing migration edits intentionally fail.

The compose database owner is intended for local setup only. Before deployment, create separate migration-owner and runtime roles. Runtime requires SELECT on programmes/users, SELECT/INSERT/DELETE on sessions, SELECT/INSERT/UPDATE/DELETE on login_attempts, SELECT/INSERT on examinations and SELECT/INSERT on audit_events. Do not grant DDL, TRUNCATE, trigger disabling, audit UPDATE/DELETE, or superuser capabilities. SQL triggers do not protect against a database owner or infrastructure administrator.

## Deployment target

Build with `npm ci` and `npm run build`. Run the API using its compiled entry point with DATABASE_URL, APP_ORIGIN, PORT and COOKIE_SECURE supplied by the service manager. Run `next start` from apps/web. Put an HTTPS reverse proxy in front of Next.js and expose only that port to the LAN. API remains loopback-only. Set NODE_ENV=production and COOKIE_SECURE=true. Configure exact public HTTPS APP_ORIGIN. Supply certificates trusted by all examination devices. Production process supervision, proxy configuration and installer remain to be completed and verified.

## Backup and recovery target

Use PostgreSQL `pg_dump --format=custom` with a secure service credential; encrypt backups and keep a separate offline copy with access restrictions. Never pass real passwords in command arguments or logs. Restore to an isolated database with `pg_restore`, verify migrations, record counts and assessment/audit integrity, then test login and representative workflows. A restore drill has NOT been completed. Retention periods, recovery point/time objectives and backup responsibility need institutional policy before commissioning.

## Administrator workflow

Bootstrap the first super administrator using the documented CLI. Sign in, select Nursing or Midwifery, fill examination configuration and save. The register displays the database record after a successful save. Complete station/roster setup, then open marking to freeze it. Use Delivery for candidate admission, team planning/pairing, coordinated starts, live monitoring and supervised laptop replacement. All station timers remain fixed; replacement never grants fresh time. Candidate and examiner registration and draft assignments are now available through the interface; see USER_GUIDE.md. Additional administrator accounts still require controlled provisioning.

## Station setup update

Apply migration 003 before running release 0.3. Station configuration and assessment checklists are editable only in examination drafts. Allocate examiners in the Stations screen after assigning them to the examination. Configuration checks do not activate examinations. Scoring previews never save candidate marks. See STATIONS.md for runtime grants and configuration limits; USER_GUIDE.md covers the staff workflow.

## Known operational gaps

Release 0.4: migration 004 must run before the new assessment API starts. The Marking screen opens staff marking and freezes setup; it does not start candidate delivery or timers. Close requires all expected submissions and cannot reopen through the current UI. Use fictional data in local practice. Submitted records are immutable, and operational amendments, incomplete closure and staff replacement/recovery procedures remain to be implemented and tested. See ASSESSMENTS.md for runtime grants, receipt confidentiality and known limits.

No password recovery/rotation UI, MFA, administrator-account management UI, session inventory, session cleanup scheduler, IP/global login throttling, security event monitoring, audit export, or log-retention policy yet. Per-account throttling can be abused to lock a known username and must be complemented by institution-approved recovery and edge rate limits. Recorded candidate identity/device checks and station-level examiner assignments are implemented; formal attendance, device attestation and institutional verification acceptance remain pending. Database connection pool max is 15; 25 examiner concurrency remains a future measured test target. Health endpoint verifies database reachability only.

Release 0.5 adds manual encrypted recovery downloads from loaded examiner forms. Do not collect recovery passwords, files or plaintext entries in support logs. Files cannot be centrally revoked or deleted; establish approved-device and retention rules before institutional use. Check browser downloads and delete obsolete copies after confirmed server saves. Recovery requires online sign-in and server validation; it is not full offline application support. See DRAFT_RECOVERY.md. No migration is needed.

Release 0.6 adds client-side encrypted device autosave and foreground draft sync; see [AUTOMATIC_DRAFTS.md](AUTOMATIC_DRAFTS.md) for key lifecycle, version/conflict behavior, storage failures, password/retention limits and operating steps. There are no new endpoints or PostgreSQL migrations. Existing server authorization and immutable-submission rules still apply.

Release 0.7 requires migration 005 before API startup. See [CANDIDATE_DELIVERY.md](CANDIDATE_DELIVERY.md) for new runtime grants and candidate/session configuration. Keep the database host clock synchronized: deadlines persist across process outages and candidates do not receive time merely by disconnecting. Individual pauses persist remaining milliseconds. Candidate codes must be handed out privately after actual identity/device checks; never copy them to logs or shared screenshots. Reissue invalidates previous access and clears that candidate sign-in lockout; revoke does not pause the timer. Cancellation is terminal and does not waive examiner marks or constitute attendance. Test operational outage/clock/backup recovery before institutional use.

Windows build verification: `CAOSCE_SINGLE_WORKER_BUILD=true` selects the installed Next.js experimental cpus=1/staticGenerationMaxConcurrency=1 settings to work around the observed EPERM during parallel static-page generation. Leave it unset for normal build parallelism. This is a build workaround, not a deployment hardening or runtime-capacity setting. It was checked against the installed Next.js configuration types/implementation and static-generation documentation; review it when upgrading Next.js.

## Windows build folder workaround verified in release 0.9

If Next compilation/type checking succeeds but generated `.segments` subdirectories fail with Windows EPERM, use a fresh ignored build directory and serialize filesystem worker operations for that build process. No application/data files need to be deleted:

```powershell
$env:CAOSCE_BUILD_DIR = '.next-review-serial'
$env:CAOSCE_SINGLE_WORKER_BUILD = 'true'
$env:UV_THREADPOOL_SIZE = '1'
npm run build
```

This combination passed the complete local release 0.9 build; changing only the compiler or single static-generation worker did not reliably resolve the folder error. These are process environment settings, not changed production defaults. When starting a built frontend with a nondefault directory, set CAOSCE_BUILD_DIR to that same directory. Use a clean deployment target and verify its own production build/start procedure before examination use.
