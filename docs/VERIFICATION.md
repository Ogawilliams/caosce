## Windows practice distribution — 24 October 2026

Added guided first setup, a combined application launcher and plain-language installation instructions. The server is installed once; wired examiner/candidate PCs use browsers. No real database was created or replaced by these checks.

- PowerShell installer syntax and JavaScript syntax checks passed.
- Two launcher tests passed: invalid/missing configuration and builds are rejected; an occupied port is rejected without stopping its owning service.
- Docker Compose configuration validation passed with a placeholder password; no containers were started.
- Frontend/backend type checks passed (`work/installation-typecheck.log`).
- Full installer execution, lifecycle startup/shutdown and clean-PC installation remain **unverified** because Docker Desktop's Linux engine was not running. Node.js/Docker prerequisites and internet are not bundled. The package is explicitly marked HTTP practice/acceptance testing, with HTTPS and backup restoration still outstanding.

## Temporary access without browser pairing — 24 October 2026

Local preview runs with `BROWSER_PAIRING_REQUIRED=false`. The candidate page hides station pairing, staff team plans hide pairing setup, live monitoring reports no pairing requirement, and server station/team readiness checks respect the same setting. Matric lookup selects exactly one eligible active examination. Saved pairing configuration is retained for later restoration.

- Type checks passed (`work/free-access-typecheck.log`).
- Isolated production build passed (`work/free-access-build.log`).
- Browser/PostgreSQL regression: 3 passed, 0 failed, 0 skipped (`work/free-access-tests.log`), covering temporary access without a station cookie on an existing pairing-required team, valid encrypted recovery secret, unknown candidate rejection, restored strict pairing, team start, timed handoff and frozen rotations.
- Live preview browser check confirmed policy disabled, pairing prompt absent, and matric-only lookup reaching the admission/exam check without a station cookie (`work/check-free-access.cjs`).
- No candidate records, admissions, exam timings or saved team/device settings were changed merely to enable preview access. Operational readiness is not claimed.

## Matric-number candidate entry — 24 October 2026

Candidate entry now accepts only matric number. Staff/candidate URLs are separate with no cross-links on entry screens. Examination context comes from a valid station-pairing cookie; admission, active team membership, station matching and server deadlines remain enforced. Legacy code-based API sessions remain compatible, with their circuit browser fixtures signing in through that API explicitly.

- Type checks and isolated production build passed (`work/matric-final-typecheck.log`, `work/matric-final-build.log`).
- Six circuit/scoring/schema checks passed, including real Chrome encrypted draft recovery, cutoff enforcement and no backward navigation (`work/matric-final-tests.log`); that run initially failed the added pairing reload test because the test filled the transient entry field before session restoration. The test now waits for the recovery form before entering matric number.
- Final paired-station Chrome/PostgreSQL check passed: matric-only access, rejected missing pairing/unadmitted/unknown candidates, wrong-station denial, case normalisation, encrypted recovery after reload, and timed handoff (`work/matric-pairing-verified.log`, 1 passed).
- Live preview browser check passed for separated pages, absent ID/exam-number/code inputs, rejection on an unpaired laptop and 390px overflow check. Screenshots: `work/matric-candidate-desktop.png`, `work/matric-candidate-mobile.png` (synthetic unpaired identifier only).
- Source archive excludes working databases, credentials and test artifacts. No production readiness or load/security certification is claimed.

# Verification record

## Release 0.26 — shared professional interface (24 October 2026)

Full real-PostgreSQL/unit/Chrome regression: **46 passed, 0 failed, 0 skipped**, exit 0 (`work/uniform-ui-verified-tests.log`). Final focused browser/circuit run after keyboard-focus visibility refinements: **3 passed, 0 failed, 0 skipped**, exit 0 (`work/uniform-ui-final-browser-tests.log`). The full suite was not repeated after that small final styling refinement. Final optimized API/frontend build passed with isolated .next-uniform-ui and single-worker settings (`work/uniform-ui-build.log`); separate type checking passed (`work/uniform-ui-typecheck.log`).

- One local Inter/navy/blue foundation now styles staff, examiner and candidate pages. Shared variables define typography, surfaces, borders, card/control corners, shadows and primary actions. Results-specific shell overrides were removed while retaining its statistics, downloads, empty state and branded report settings.
- Navigation has decorative accessible-name-neutral SVG icons, consistent left alignment, a clear active state and horizontal mobile scrolling that reveals the current tab. Staff and candidate branding match. Forms, fieldsets, cards, tables, notices, errors, badges, buttons and focus/disabled states share the same foundation.
- The browser workflow visits all ten administrative screens at 1440px and 390px, selects the examination where applicable and confirms no document-level horizontal overflow. Keyboard entry through Skip to content passed. Existing candidate selection, exact retry, Procedure allocation, examiner visibility and exam-to-station setup checks still pass.
- Representative desktop/mobile screenshots of login, examinations, registration, assignments, stations, Delivery, Question bank, Results and the running candidate examination were visually inspected. Early review corrected centred navigation and revealed the active mobile tab. Final review also improved visually hidden skip-link clipping and reset screenshot scroll position so sticky navigation is captured accurately.
- Candidate timer, MCQ answer selection, encrypted reload/reconnection and zero-time locking passed in the focused final run. Existing permissions, scoring, six-station protocol, pairing/replacement, concurrent marking, imports and reports passed in the complete run. This release changes presentation and navigation visibility, not examination rules or institutional PDF branding.
- The running preview served release 0.26 and its health endpoint returned ok. No new database migration was required and no real preview enrolments, examiner allocations, attempts or scores were created by visual verification. Source packaging excludes local databases, credentials and generated builds.

Shared styling guidance: [INTERFACE_STYLE.md](INTERFACE_STYLE.md). Operational acceptance remains tracked separately in [READINESS.md](READINESS.md).

## Release 0.25 — separate station creation and marking configuration (24 October 2026)

Final full real-PostgreSQL/unit/Chrome regression: **46 passed, 0 failed, 0 skipped**, exit 0 (`work/station-workflow-verified-tests.log`). Focused station/assessment/scoring/result-sheet/browser checks passed **10 tests**, exit 0 (`work/station-workflow-focused-tests.log`). The optimized API/frontend build passed with isolated .next-station-workflow and single-worker settings (`work/station-workflow-build.log`); separate final type checking passed.

- Examination creation opens Stations with the new examination selected; existing examination cards offer Set up stations. Station creation asks only for type, name, code and an unused matching position. Create and configure opens marking configuration immediately. Odd Procedure/even Question positions and fixed 600-second timing remain enforced.
- The strict administrator/draft-only shell endpoint saves blank stations with revision/audit records. API checks reject duplicate identities/positions, wrong parity and extra timing fields. Readiness continues to reject missing prompts, keys, checklists and examiner allocations. Existing full creation and Question-bank copies remain supported.
- Real Chrome creates an examination, verifies automatic navigation/selection, creates Question Station 2 without grading fields, configures two MCQs totalling five marks, and verifies persistence. It creates Procedure Station 1, saves a 50-mark checklist, verifies the out-of-50 preview, and confirms the next Question position is 4. The 390px layout check passed. Creation, configuration and Question-editor screenshots were visually inspected; Question editing hides Procedure examiner controls.
- Migration 020 adds maximum_mark (1–1000), retains compatible Procedure defaults of 100 and backfills existing Question totals. Historical revisions and finalized assessments are preserved. Submitted assessment tests verify 75% becomes 30/40, and result-sheet tests retain the weighted total while displaying that custom maximum. Question maxima derive from their saved question marks. The default of 100 is a configurable software convention, not an asserted Council mark requirement.
- Candidate assignments, examiner pools, 25-examiner concurrency, immutable one-grade submissions, timers/no-back-navigation, encrypted recovery, pairing/replacement, team starts, imports, reports and PDF checks passed in the full run. No tests were skipped; synthetic verification did not enrol, start or grade real preview candidates.
- The local API restarted after additive migration 020 and its health check passed. Current workflow and compatibility details are in [STATION_SETUP_WORKFLOW.md](STATION_SETUP_WORKFLOW.md). Wider hardware, offline delivery, restoration and institutional acceptance remain outstanding; production readiness is not claimed.

## Release 0.24 — candidate selection and Procedure examiner allocation (24 October 2026)

Final full real-PostgreSQL/unit/Chrome regression: **45 passed, 0 failed, 0 skipped**, exit 0 (`work/assignment-verified-tests.log`). The focused assignment/registration/station/search/import run also passed **6 tests**, exit 0 (`work/assignment-focused-tests.log`). Final optimized API/frontend build passed using isolated .next-assignment, single-worker settings and UV_THREADPOOL_SIZE=1 (`work/assignment-build.log`). Separate final type checking passed (`work/assignment-typecheck.log`).

- Assignments now offers checkbox selection across eligible-candidate searches/pages, per-candidate examination numbers and atomic batch submission through the existing protected import preview/commit service. The retained single-candidate form is expandable; optional CSV import no longer obscures selection. Explicit programme/session and empty/locked-roster guidance explains why a candidate may not be offered. Pending batch commits lock competing assignment controls and preserve the original receipt for retries.
- Real Chrome selected two candidates across separate searches, rejected duplicate examination numbers without creating any enrolments, simulated a committed request whose response was lost, retried the same operation and confirmed exactly two saved assignments. The roster persisted after refresh. The browser then used the retained single-candidate form to fill a third place and confirmed that a candidate from the wrong academic session was excluded. Candidate and station screens passed document-overflow checks at 390px.
- Station configuration now lists registered active examiners and provides the prerequisite Add examiner to examination action on the same screen as Procedure allocation. Browser checks added two examiners, allocated both to one Procedure station, verified both database rows, confirmed that Question stations have no allocation selector, and signed in as an examiner to verify their assigned Procedure station was visible.
- Existing API tests continue to cover frozen non-draft rosters, permissions, inactive accounts, assignment removal, capacity races, eligibility, duplicate allocations and Procedure-only examiner pools. The full run also passed the six-station timing, encrypted recovery, automatic scoring, coordinated starts, paired browsers/replacement, 25-examiner concurrency, result reports and PDF checks, including migration 019's historical null-key safeguard.
- Assignment and station screenshots with synthetic records were inspected. Optional CSV import was collapsed, current programme/session requirements surfaced, empty examiner preparation states clarified and an obsolete coordinated-rotations-pending message corrected. No eligibility checks or station-type restrictions were relaxed. No new migration was required.
- The first focused attempt could not connect to local PostgreSQL under restricted networking; after the local-network permission grant the focused and complete runs passed. The running preview health check returned ok. A read-only check found an existing draft with one eligible unassigned candidate; no real candidate or examiner assignments were created by verification. The source archive excludes local data, credentials and generated builds.

Current workflow: [ASSIGNMENT_WORKFLOWS.md](ASSIGNMENT_WORKFLOWS.md). Wider deployment, hardware/kiosk, offline delivery, restoration and institutional acceptance limitations remain in [READINESS.md](READINESS.md); this is not a production-readiness claim.

## Release 0.23 — station replacement, question sets and monitoring (24 October 2026)

Full real-PostgreSQL/unit/Chrome regression: **44 passed, 0 failed, 0 skipped**, exit 0 (`work/completion-verified-tests.log`). Final focused database circuit check after adding migration 019: **2 passed, 0 failed, 0 skipped**, exit 0 (`work/completion-key-guard-tests.log`). The full browser suite was not repeated after that final database-only guard and its legacy fixture were added. Optimized API/frontend build passed with isolated .next-completion, single-worker settings and UV_THREADPOOL_SIZE=1 (`work/completion-build.log`); separate type checking passed.

- Migration 017 permits an explicit supervised replacement during the original team hour. Checks cover administrator-only authorization, confirmation, stale versions, expiry capped at the original end, consumed-code rejection, failed audit rollback, immediate revocation of every bound candidate session, successful backup pairing/re-login, preserved server-saved answers and exact unchanged deadlines. No extra time, restart or late-answer recovery was introduced.
- Migration 018 supports frozen multi-question keys, MCQ_SET_V2 and summed result maxima. Unit checks cover full/partial/blank scoring, invalid answer shapes/options/identifiers, duplicate IDs, maximum marks/question count, nested key privacy and compatibility with MCQ_EXACT_V1. PostgreSQL checks verify automatic timeout scoring, combined result denominators, rejected forged scores and immutable responses. Bank revisions and independent station copies preserve complete question sets.
- Real Chrome checks choose both questions, persist an encrypted outbox through reload/private-code unlock, sync after reconnect and hide all answer inputs at local zero while offline. Back-navigation, early finish and extra-time actions remain rejected. The authoring browser check creates and saves a second bank question and verifies that the new-entry form resets. A focused browser run also passed before the full run (`work/completion-final-browser.log`, 2 passed).
- The read-only monitor is restricted to exam:control. Anonymous/examiner access is rejected, physical positions come from frozen routes, and projections contain no snapshots, responses, scores, answer keys or credentials. Browser checks verify displayed station/progress and no document overflow at 390px. Desktop monitor, multi-question candidate and mobile bank screenshots were visually inspected; monitoring columns were spaced and stale pairing-pending messages corrected.
- Migration 019 closes the historical JSON-null-key case: a written Question snapshot cannot acquire an automatic MCQ score. Its focused PostgreSQL test exercises rejection alongside valid single/multi-question scoring and the fixed six-station protocol.
- Earlier local verification failures were test selectors (staff Sign in securely and an explicit accessible label for the additional-question key), plus a cleanup fixture that incorrectly expected a session tied to the replaced device to remain valid. These were corrected; the full run above passed. Adding/removing bank questions now marks the form dirty, and successful creation clears controlled additional-question fields.
- Existing 25-examiner concurrency, authentication, imports, encrypted drafts, team starts, pairing, marking, reports and PDF checks passed in the full run. Tests use isolated synthetic databases; real preview candidates were not started or altered.
- The preview API was migrated additively through 019 and its health check passed. The source archive and current/plain-language guides were updated. No deployment or real result publication occurred.

Backup restoration was not performed: local pg_dump/pg_restore tools were unavailable and the Docker database engine was not running. Hardware attestation, OS kiosk enforcement, trusted offline late timing, complete offline delivery, real wired-LAN capacity/security acceptance and formal result approval/publication remain outstanding. See [STATION_OPERATIONS.md](STATION_OPERATIONS.md), [START_HERE.md](START_HERE.md) and [READINESS.md](READINESS.md). Production readiness is not claimed.

## Release 0.22 - paired candidate browsers and supervised hand-off

Complete real-PostgreSQL/unit/browser regression run: **42 tests passed, 0 failed, 0 skipped**, exit 0 (`work/station-pairing-verified-tests.log`). Final focused pairing/browser check passed **1 test, 0 failed, 0 skipped**, exit 0 (`work/station-pairing-final-browser-tests.log`) after adding the hand-off countdown, terminal-position handling and revoked-session key cleanup. Final optimized API/frontend build and type checks passed (`work/station-pairing-verified-build.log`), using isolated `.next-station-pairing`, single-worker settings and UV_THREADPOOL_SIZE=1. The full 42-test suite was not repeated after those final focused changes; the final affected workflow was rerun successfully.

- Migration 016 preserves existing plans as logical previews and defaults new plans to station enforcement. Existing logical fixtures explicitly retain their intended mode; their security/scoring/timer behavior still passes.
- New real-PostgreSQL checks issue six one-use pairing codes, race concurrent claims, verify one success per code, cookie attributes and ciphertext/hash-only credential storage, reject examiner access and invalid positions, and verify revocation/re-pairing before start. Re-login binds the new device version; replaced sessions fail authentication.
- A candidate cannot log in without the correct station credential. Team start checks full-hour pairing/session validity and correct starting positions. After automatic rotation, all old station views have no current question/response and old browsers cannot submit or replay answer actions. Re-login at the correct next station retains the exact previous deadline, accepts a valid answer and leaves team start time unchanged.
- Real Chrome checks enter a pairing code through the public station setup form, sign in and unlock candidate saving, observe the next-station hand-off with no answer inputs, sign out for the next candidate and log in at the next paired browser profile. The remaining deadline is unchanged. The 390px document-overflow check passed. The final desktop screenshot was inspected, including the live hand-off countdown; controls do not overlap.
- A final cancellation check initially expected a cancelled view, but the existing cancellation workflow intentionally revokes the session/admission. The corrected test requires HTTP 401 and verifies CANCELLED persistence and removal of the session; that behavior was preserved. Revoked/expired frontend sessions also clear local plaintext/key references while retaining encrypted records under the recovery policy.
- Existing coordinated starts, six-station expiry/no-back-navigation, encrypted recovery, 25-examiner concurrency, reporting, registration/import and security tests passed in the full regression run. Wider physical-device/security/accessibility acceptance remains pending.
- The local preview API was restarted with additive migration 016. Frontend API health returned ok; synthetic tests did not pair, start or modify real preview candidates. Documentation and source archive updated. See [STATION_PAIRING.md](STATION_PAIRING.md).

This identifies browser profiles, not physical hardware. Mid-run backup-device replacement is deliberately not supplied, examiner checklist access is not tied to station occupancy, and OS kiosk enforcement, complete offline question delivery and centre wired-LAN acceptance remain unfinished. Candidate hand-off is supervised sign-out/re-login, with no timer pause or unsynced-answer transfer. Production readiness is not claimed.

## Release 0.21 - candidate station movement guidance

Final complete real-PostgreSQL/unit/browser suite: **41 tests passed, 0 failed, 0 skipped**, exit 0 (`work/station-movement-verified-tests.log`). Optimized API/frontend build and type checks passed (`work/station-movement-build.log`) using isolated `.next-station-movement`, single-worker settings and UV_THREADPOOL_SIZE=1. Focused movement/circuit browser checks passed four tests (`work/station-movement-focused-tests.log`).

- New projection tests cover every frozen starting offset, sorted visit order and the Station 6-to-1 boundary. Only visit, physical position and station type are projected; future prompts, titles, choices, keys and candidate details are excluded. Legacy snapshot position fallback remains supported.
- Guidance tests distinguish Ready, Running, expired/disconnected, final-station, Finished, Cancelled and missing-position states. Expired guidance explicitly warns that the live schedule may have advanced; it does not invent a new offline current station or suggest wrapping after the sixth visit.
- The real browser goes offline at Question station 2, observes zero, confirms the radio options and old prompt disappear, and sees Station 2 locked with Station 3 as the next scheduled stop. Existing reconnect, authoritative rotation, encrypted device recovery and no-back-navigation checks pass. New team API assertions confirm movement metadata follows the planned offsets.
- The locked-state synthetic desktop screenshot was inspected: movement tiles, warning, zero-time countdown and recovery status fit within the page without overlapping controls. Responsive grid rules are included; a full mobile/accessibility acceptance audit is not claimed.
- Existing coordinated team starts, lost-response retry, 25-examiner marking concurrency, scoring/reports, station configuration, registration/import and security tests passed in the full run.
- The preview API was restarted; frontend API health returned ok. No database migration, score calculation or timer changes were required. Tests used isolated synthetic records. Documentation and source archive updated; see [STATION_MOVEMENT.md](STATION_MOVEMENT.md).

Movement guidance is informational. It neither pairs laptops nor transfers candidate sessions, proves physical occupancy, supplies new offline questions or enforces an OS kiosk. Server deadlines and late-write rejection remain authoritative. Full physical hand-off, centre wired-LAN acceptance and complete offline operation remain unfinished; production readiness is not claimed.

## Release 0.20 - coordinated logical team starts

Final complete real-PostgreSQL/unit/browser suite: **39 tests passed, 0 failed, 0 skipped**, exit 0 (`work/team-start-verified-tests.log`). Final optimized API/frontend build and type checks passed (`work/team-start-verified-build.log`), using isolated `.next-team-start`, single-worker settings and UV_THREADPOOL_SIZE=1. Focused circuit/team-start API checks passed four tests; the focused team-start/browser run passed two tests before the final progress-refresh correction. The final full run includes that correction and its new assertion.

- New frozen-route tests cover all six starting offsets, physical odd/even parity and forward visit order. Swapped visits are rejected; existing standalone snapshots remain valid without rewriting history.
- Real PostgreSQL/API checks require six Ready attempts linked to the plan, active full-hour access and sessions, current plan version, administrative authorization and confirmed readiness. Missing candidates and insufficient access duration reject the start without changing attempts. Individual planned candidate Start is denied; READY instructions/answer choices are hidden.
- Injected team-audit failure rolls back all six attempt updates and the run receipt. Concurrent exact start requests return one identical timing receipt. New operations cannot restart the team, and replay after all attempts finish returns the original result. Team-run history rejects mutation.
- All six first deadlines are identical and exactly ten minutes after the saved start. Rotated Question responses score against their frozen keys; automatic forward rotation includes Station 6 to 1, and catch-up finishes all six visits without fresh time, restart or backward navigation. All three Question scores per candidate persist under their original station identity.
- A real Chrome browser signs in a planned candidate, unlocks encrypted device saving and verifies the waiting screen has no individual Start button. An administrator starts the team while the browser deliberately loses the successful response, then retries the exact original operation. The candidate enters the timer automatically. The final browser also verifies all six staff progress entries refresh to RUNNING. The final synthetic screenshot was inspected with no overlapping controls; the rotation table remains horizontally scrollable.
- Existing station configuration, encrypted recovery, fixed-circuit expiry, 25-examiner concurrency, scoring, reports, registration/import and security checks passed in the full run. Broader browser/device and hardware acceptance remains pending.
- Preview API restarted with additive migration 015; frontend API health returned ok. Tests used isolated synthetic records and did not start or modify real preview candidates. Documentation/source archive updated. See [TEAM_STARTS.md](TEAM_STARTS.md).

This is coordinated logical execution. Physical station-laptop pairing, candidate session hand-off, examiner occupancy enforcement, wave scheduling, managed kiosk lockdown, complete offline delivery and centre wired-LAN acceptance remain incomplete. Existing unlinked attempts remain standalone and cannot be silently adopted. No finished six-laptop centre controller or production readiness is claimed.

## Release 0.19 - saved team rotation planning

Final complete real-PostgreSQL/unit/browser suite: **37 tests passed, 0 failed, 0 skipped**, exit 0 (`work/team-plans-verified-tests.log`). Optimized API/frontend build and type checks passed (`work/team-plans-build.log`) using isolated `.next-team-plans`, single-worker settings and UV_THREADPOOL_SIZE=1. The focused team API/browser run passed two tests before the final database-history guard and table styling were added; the final full run includes those changes.

- Rotation tests cover all six offsets, six unique visits, three Procedure/three Question stations, alternation through the 6-to-1 boundary and collision-free station occupancy for each planned round. Invalid offsets are rejected.
- Real PostgreSQL/API checks cover anonymous/examiner/untrusted-origin denial, duplicate membership/slots, inactive or unenrolled eligibility validation, durable plans, stale versions, competing team assignments and concurrent edits. Archive releases candidates for a replacement plan. An injected audit failure rolls back the plan; database deletion and unversioned updates are rejected. Plans become read-only after the examination opens.
- A real Chrome browser signs in as an administrator, selects Delivery and a draft exam, edits/saves a team plan, inspects all six candidate rows and reloads to confirm persistence. The 390px document-overflow check passed. The final synthetic desktop screenshot was inspected: two-column slots and a horizontally scrollable rotation table remain within their card, with no overlapping controls. Broader accessibility/device testing remains pending.
- Existing encrypted candidate recovery, six-station timeout/rotation/no-back-navigation, 25-examiner concurrency and scoring/security/import tests passed in the combined run.
- The local preview API was restarted and additive migration 014 applied without replacing existing records. The frontend API health request returned ok. No synthetic team records were inserted into the preview by the test fixture.
- Documentation and source archive updated. See [TEAM_PLANS.md](TEAM_PLANS.md).

**Execution remains incomplete:** plans are preparatory PostgreSQL records and schedules. Saving one never starts or resets an attempt. Runtime attempts still start at station 1. Coordinated wave starts, station-device pairing, physical candidate hand-off, complete offline delivery and managed kiosk enforcement remain pending. This release does not claim a finished physical six-laptop controller or production readiness.

## Release 0.18.1 follow-up - 25-examiner concurrency evidence

A new repeatable real-PostgreSQL HTTP test verifies 25 separate authenticated examiner sessions and up to 50 simultaneous save/submission retries. Final focused marking/concurrency run: **2 tests passed, 0 failed, 0 skipped**, exit 0 (`work/examiner-concurrency-verified-tests.log`). API/frontend type checks passed (`work/examiner-concurrency-typecheck.log`). No runtime source, schema, scoring, timer or UI code changed; the preceding optimized application build remains the applicable build evidence. The full 34-test/browser suite from candidate recovery was not rerun for this test/documentation-only change, and no full 35-test result is claimed.

- Three independent autosave bursts preserve candidate/examiner ownership, scores and versions. Exact duplicate operation requests return identical receipts without duplicate writes. Cross-examiner reads do not expose private drafts.
- Twenty-five final submissions with simultaneous exact retries create 25 final records and 25 submission audit events; persisted score, owner and version checks pass.
- All 25 examiners then compete to finalize one additional candidate at that station: one succeeds, 24 receive conflict responses, one immutable final mark persists and later edits fail.
- Final observed autosave p95 latencies were 622.47 / 165.28 / 173.91 ms; the 50-request submission/retry burst p95 was 300.55 ms. See [EXAMINER_CONCURRENCY.md](EXAMINER_CONCURRENCY.md) for workload, all metrics and limits.
- The initial attempt was blocked by local network permissions before assertions ran; network access was granted and the test rerun. The first successful run exposed temporary-server listener warnings in the test harness. Binding one loopback listener for the fixture removed those warnings; the final combined run passed without them.
- Added `npm run test:concurrency` and included the case in the default isolated-PostgreSQL runner. Existing CI uses the test glob but has not been executed remotely. Documentation and source archive updated.

This is localhost burst/integrity evidence, not a physical wired-LAN, sustained sixty-minute or concurrent candidate CBT capacity certification. Team/device hand-off, kiosk enforcement, complete offline delivery and centre hardware acceptance remain outstanding. No production-readiness claim is made.

## Release 0.18.1 - encrypted candidate device recovery

Full real-PostgreSQL, unit and browser suite: **34 tests passed, 0 failed, 0 skipped**, exit 0 (`work/candidate-recovery-verified-tests.log`). The focused recovery/circuit run passed all five tests (`work/candidate-recovery-tests.log`). API/frontend type checks and the final optimized build passed (`work/candidate-recovery-verified-build.log`), using isolated `.next-candidate-recovery`, single-worker settings and UV_THREADPOOL_SIZE=1.

- New vault tests cover ciphertext-only persistence, private-code unlock, wrong-code and tamper rejection, origin/attempt isolation, locking, exact pending operation receipts, serialized writes, stale-tab conflicts, failed-write preservation and tombstone cleanup.
- Recovery gates reject expired, changed-station, changed-attempt/origin and stale unsent versions. Pending writes retain their original operation UUID/body for server receipt/version checks.
- The real browser blocks an answer SAVE, reloads, verifies that IndexedDB contains encrypted payload without the access code or plaintext attempt identifier, unlocks using the private access code and observes the recovered answer sync before the original deadline. The existing offline-zero lock, automatic rotation and no-back-navigation checks still pass.
- The synthetic candidate screenshot was inspected; the private-code recovery form and station timer remain visible without overlapping controls. An outdated saving-help message found during inspection was corrected; the final build includes that text correction. Full accessibility/mobile recovery coverage remains pending.
- Documentation and the source archive were updated. This frontend recovery change requires no database migration or scoring change.

Recovery is device-local and needs server access after reload. It does not enable offline application loading, new-station content delivery while disconnected, late offline answer acceptance, managed kiosk enforcement or physical team/device hand-off. Edits not yet committed to device storage can still be lost in a crash. See [CANDIDATE_RECOVERY.md](CANDIDATE_RECOVERY.md). Production readiness is not claimed.

## Release 0.18 - fixed six-station protocol correction

The earlier generic count/duration, individual Start/Finish and pause/extension behavior was audited and found incompatible with the human-specified protocol. Those older release results are historical evidence, not proof of the corrected physical examination format.

The focused fixed-circuit PostgreSQL/browser test passed (2 tests, 0 failed) in `work/circuit-browser-tests.log`; the selected security, scoring/report, device recovery, registration/import/search and circuit regression run passed 25 tests with none skipped in `work/circuit-regression-tests.log`. The first migrated full run passed 30 and failed one station fixture because its answer key was accidentally attached to a Procedure test. That fixture was corrected and its dedicated PostgreSQL rerun passed (`work/circuit-station-tests.log`). Final migrated full PostgreSQL/unit/browser suite: **31 tests passed, 0 failed, 0 skipped**, exit 0 (`work/circuit-verified-tests.log`). Complete optimized build and API/frontend type checks passed (`work/circuit-build.log`) using isolated `.next-circuit`, single-worker settings and UV_THREADPOOL_SIZE=1.

- New core tests reject five/twelve stations, wrong parity, wrong duration and missing automatic keys; opening incomplete setup is blocked. A valid six-station circuit reports 3,600 seconds.
- Real PostgreSQL checks cover automatic ten-minute boundaries, server cutoff, immutable finalized responses, automatic Question scores, rejection of early Finish/repeated Start/backward-position injection, disabled pause/resume/extension and catch-up across multiple missed boundaries without fresh time.
- Real browser checks start once, transition automatically to Question, autosave an answer, go offline, observe local zero-time input disabling while the background server moves on, reconnect to Procedure station 3 and reload without backward navigation. Context-menu/paste suppression is exercised. No browser tab-switch prevention claim is made.
- Obsolete browser/manual-finish and candidate pause/extension integration source is retained in tests/history; it is no longer a runnable acceptance criterion. Unit/security/report tests remain, assessment fixtures now contain a full six-station configuration, and station tests explicitly expect incomplete layouts to fail readiness. The new browser is focused on the corrected candidate circuit, not all previous administrative UI scenarios.

**Operational gaps remain:** physical team/station-device hand-off, managed OS kiosk enforcement, complete candidate offline/crash durability, offline next-question delivery, multi-question CBT and wired-LAN load/acceptance testing. No new unrelated feature work or full NMCN compliance/production certification is claimed. See [CIRCUIT_PROTOCOL.md](CIRCUIT_PROTOCOL.md).


## Release 0.17.1 - Results dashboard design

Full real-PostgreSQL/unit/browser suite passed **31 tests, 0 failed, 0 skipped**, exit 0 (`work/results-design-tests.log`, ignored). The final complete optimized build passed with exit 0, including the navigation-cascade correction (`work/results-design-verified-build.log`).

- Browser checks preserve the real candidate scoring/result flow, CSV downloads, PDF creation and branding updates. New checks verify all statistic headings/numbers/footers render pure white, Inter loads locally, cards stack at 390px, zero submissions hide the cards, the draft badge is accurate, and empty-state Refresh still works.
- Populated and empty synthetic screenshots were inspected. The first visual review caught outline-button styling leaking into inactive sidebar links; scoped navigation surface rules correct that cascade. The final live-preview check confirmed Inter is the computed body font, sidebar RGB(15,23,42), active link RGB(37,99,235), transparent inactive links and no horizontal overflow at 390px.
- Real preview Results loaded without a database migration or API/scoring changes. Download accessible names and all existing API data bindings remain intact. The Inter variable WOFF2 and its SIL Open Font License are bundled locally, avoiding runtime external-font dependencies.

See [RESULTS_DESIGN.md](RESULTS_DESIGN.md). This is a visual refactor; existing production-readiness and institutional acceptance limits are unchanged.


## Release 0.17 - 23 October 2026

Full real-PostgreSQL/unit/browser suite passed **31 tests, 0 failed, 0 skipped**, exit 0 (`work/enrolment-import-tests.log`, ignored). API/frontend type checks passed. Complete optimized build passed, including the examination-selection busy guard (`work/enrolment-import-verified-build.log`, exit 0). Build settings use isolated `.next-enrolment-import`, single-worker options and UV_THREADPOOL_SIZE=1.

- The shared CSV parser retains candidate-registration coverage. New assignment parser tests verify headers, case normalization, malformed CSV and strict row fields.
- PostgreSQL tests cover anonymous/examiner/untrusted-origin denial, missing candidates, inactive and mismatched records, duplicate matriculation/examination numbers, reserved inactive numbers, capacity rejection, explicit reactivation, changed payload/version and draft-only validation. Same-operation concurrent/repeated requests return one receipt. Replay after examination activation does not create new writes.
- A concurrent bulk/individual assignment race for the last place produces exactly one enrolment. Simulated summary-audit failure rolls back all enrolments, individual audit events and the receipt. Receipt history rejects mutation.
- The browser uploads an assignment CSV, previews the candidate/name/number, commits while deliberately losing the response, retries successfully and continues through station setup, examiner marking, candidate Question scoring and result/PDF workflows. The synthetic assignment-preview screenshot was visually inspected.
- Preview migration 013 was applied on API restart. An additional read-only preview UI check found no draft examination to select, so it did not exercise an import in the user database. No records were fabricated or assigned for that check. Existing records and scores are preserved.

Limits: bulk assignment covers registered candidates in draft examinations only. Examiner import, photos, attendance, XLSX, deployment/load/security/backup-restoration and institutional acceptance remain pending. No production-readiness claim is made.


## Release 0.16 - 23 October 2026

Final full real-PostgreSQL/unit/browser suite passed **29 tests, 0 failed, 0 skipped**, exit 0 (`work/candidate-search-verified-tests.log`, ignored). Complete optimized build passed with API/frontend type checking (`work/candidate-search-build.log`), using isolated `.next-candidate-search`, single-worker build settings and UV_THREADPOOL_SIZE=1.

- The new PostgreSQL test seeds 1,005 candidates and verifies page bounds/counts, non-overlapping pages, searching/paging past record 1,000, programme/status/session filters, literal percent/SQL-looking search text, examiner/anonymous denial, invalid queries and disabled-account access. It also verifies active, matching-programme/session assignment eligibility, exclusion of existing enrolments and re-eligibility after removal.
- Browser checks exercise 60 synthetic candidates across Next/Previous pages, status/session filtering, full-register name/matriculation search and eligible assignment search. Existing import lost-response retry, station configuration, examiner drafts, Question marking, CSV/PDF reports and mobile checks pass. An initial browser run failed because Academic session also matched the new session-filter label; the test now uses the exact field label, and the final full run passed.
- The live preview API was restarted; no migration was required. The Candidates screen was inspected with the new controls and a 390px width check passed. Source package and user/API documentation were updated.

Limits: legacy array clients remain capped at 1,000 candidates. Live offset pages can shift under concurrent writes. Examiner and examination-roster lists retain existing behavior; broad load/security/backup-restoration and institutional acceptance remain pending.


## Release 0.15 - 23 October 2026

The full real-PostgreSQL/unit/browser suite passed **28 tests, 0 failed, 0 skipped**, exit 0 (`work/candidate-import-tests.log`, ignored). Frontend/backend type checks passed. The optimized build, including the final table/mobile layout and candidate-access wording, passed with exit 0 (`work/candidate-import-verified-build.log`), with isolated `.next-candidate-import`, single-worker settings and UV_THREADPOOL_SIZE=1.

- CSV parser tests cover UTF-8 BOM, reordered headers, quoted commas/newlines/double quotes, malformed syntax, field errors and the 500-row boundary.
- Integration tests verify preview without candidate writes, anonymous/examiner/untrusted-origin denial, input bounds, duplicate rows, existing/inactive candidates, stale previews, same-operation concurrent replay, competing distinct imports, all-or-nothing auditing and append-only receipts. Simulated import-audit failure leaves no candidates, individual audit events or receipt.
- The browser previews an invalid CSV, blocks import, previews a corrected file, commits it while deliberately losing the server response, retries and verifies exactly one candidate in PostgreSQL. Existing station creation/configuration, examiner drafts, Question bank delivery/scoring, reports and PDF flows continue to pass.
- Migration 012 applied to the existing preview on API restart. The live Candidates screen was exercised with a preview-only synthetic CSV, without registering it. Desktop screenshot inspected. An initial mobile-width check exposed an intrinsic table-width issue; setting the import panel minimum width to zero fixed it, and the final 390px width check passed.

Limits: bulk import covers candidate registration, not examination enrolment, examiner imports, photos or XLSX. Existing candidate browsing still has a 1,000-record limit. Full production security/load/backup-restoration and institutional acceptance remain pending. No production-readiness claim is made.


## Release 0.14.1 - 23 October 2026

Full real-PostgreSQL/unit/browser suite passed **26 tests, 0 failed, 0 skipped**, exit 0 (`work/station-setup-tests.log`, ignored). The complete optimized build passed (`work/station-setup-build.log`) using the existing Windows single-worker/UV-thread workaround and isolated `.next-station-setup` build directory.

- Schema coverage accepts an unconfigured draft Procedure station while retaining positive weight and valid criterion rules. PostgreSQL checks confirm persistence without checklist/examiners, readiness blockers and refusal to open marking with a missing checklist.
- Browser coverage confirms the creation form has no checklist or examiner assignment controls, saves the station first, then configures checklist items and assigns an examiner. Existing history, scoring preview, Question bank/candidate automatic marking, encrypted recovery, results and PDF checks pass.
- The preview API was restarted with the updated validation; existing records required no migration. The generated station screenshot was inspected. Documentation explains the new two-step workflow.

This is a workflow adjustment, not production certification. Existing deployment, load, security, recovery and institutional acceptance limits remain.


## Release 0.14 - 23 October 2026

Full real-PostgreSQL/unit/browser suite passed **26 tests, 0 failed, 0 skipped**, exit 0 (`work/bank-tests.log`, ignored). Frontend/backend type checks passed. Complete optimized build passed with `CAOSCE_BUILD_DIR=.next-bank-serial`, `CAOSCE_SINGLE_WORKER_BUILD=true`, `UV_THREADPOOL_SIZE=1` (`work/bank-build.log`).

- New bank integration coverage verifies administrator-only access, anonymous/examiner denial, strict MCQ/filter validation, unique archived codes, programme/search/pagination, conflicting concurrent edits, archival/reactivation and append-only history.
- Copy checks verify draft-only and matching-programme enforcement, rejection of client answer-key injection and stale bank versions, immutable copied prompt/key/weight/source version, preserved provenance for metadata changes and detachment after question changes. Bank/audit writes roll back together on simulated audit failure; audit summaries omit answer keys.
- The full browser workflow now creates an MCQ in the bank and copies it to a Question station before candidate delivery and automatic scoring. Existing Procedure grading, recovery, results and PDF workflows still pass.
- The preview database was migrated to 011 without replacing existing records, the API restarted, and the Question bank loaded through the live frontend. Desktop screenshot inspected; a 390px mobile width check passed. The bank form also warns before leaving unsaved edits.

Limits: no bulk import/export, multi-question stations, randomized selection or question approval workflow. No production readiness, load certification, full accessibility/device coverage, backup-restoration or deployment-security acceptance is claimed.


## Release 0.13 - 23 October 2026

The final full PostgreSQL/unit/browser run passed **25 tests, 0 failed, 0 skipped**, exit 0 (`work/sheet-verified-tests.log`, ignored), and the temporary cluster shut down cleanly. The complete build passed, exit 0, with API/frontend type checking and four generated pages, using `CAOSCE_BUILD_DIR=.next-sheets-serial`, `CAOSCE_SINGLE_WORKER_BUILD=true` and `UV_THREADPOOL_SIZE=1` (`work/sheet-build.log`). The final build also includes a display-only wording change identifying the examiner-pool model.

- New deterministic calculation tests verify station-weighted percentages, the 50% boundary, PASS/FAIL counts and denominators, incomplete totals remaining null, and the individual completed-station score strings.
- Settings tests cover required institution identity, colour/pass-mark bounds, invalid logo input, administrator/examiner permission differences, optimistic version conflicts and append-only configuration revisions. PDF endpoint tests verify real PDF bytes, response type, exact-byte SHA-256 and refusal to serve PDF when report auditing fails.
- The assessment integration test now uses two students and two examiners in one Procedure station. An already-graded student rejects the other examiner; competing final submissions for the second student produce one 200 and one 409. Counts are one required grading per student, not per examiner. Audit rollback, submitted immutability, safe request replay and result/CSV evidence remain tested.
- Station allocation tests accept a pool of 12 examiners, reject duplicates/ineligible assignments and retain inactive-allocation readiness checks. Single/dual legacy API metadata does not impose one/two-examiner pool limits.
- Browser coverage configures institutional branding, verifies blue submitted/green pass/red fail counts, downloads the actual branded PDF and both CSV reports, and retains candidate MCQ/Procedure/recovery/timer/results/mobile checks.
- PDF rendering was checked with bundled PDFium. The actual browser download is a clean one-page table with institution header, all six requested columns, the registered matric number, completed station marks and weighted 81.25% PASS. A synthetic 28-student/100-station-entry fixture renders as five pages with repeated branding/table headers and page references; text extraction confirms every candidate, the final station entry and a Unicode dotted-O name. All five rendered pages were visually inspected via a contact sheet, with first-page detail inspected separately. The latest layouts show no clipping/overlap. A narrow Serial number heading found during initial inspection was widened before the final run.
- Early checks found test fixtures referring to obsolete dual-grading/allocation expectations and an API binary-buffer serialization issue. Those were corrected, and the final full run passed. No passing result is claimed for those early runs.
- Migrations 009/010 applied to the existing preview without deleting or rewriting submitted assessment histories. The latest API was restarted with the verified PDF streaming path. Institutional sample data was confined to the disposable database and QA files, not the preview.

See [RESULT_SHEETS.md](RESULT_SHEETS.md). The user-approved model is multiple examiners handling different students at a Procedure station, one final grading per student/station, software-marked Questions, configured station weights and a 50% default pass mark. Reports remain working/unpublished. Institutional branding is entered through the Result sheet settings form; the actual institution name/logo was not invented. Publication, formal amendments/attendance policy, broad image validation and institutional/professional-body/security/load/recovery acceptance remain pending.


## Release 0.12 - 23 October 2026

The complete real-PostgreSQL/unit/browser run passed **22 tests, 0 failed, 0 skipped**, exit 0 (`work/report-tests.log`, ignored), and the temporary cluster stopped cleanly. After adding an explicit Unicode round-trip assertion to the CSV unit test, that focused test passed again (1 passed, exit 0); application code was unchanged. Type checking passed. The final full build passed, exit 0, with API compilation, frontend TypeScript validation and four pages generated, using `CAOSCE_BUILD_DIR=.next-reports-serial`, `CAOSCE_SINGLE_WORKER_BUILD=true` and `UV_THREADPOOL_SIZE=1` (`work/report-build.log`).

- CSV unit coverage checks quoted commas/quotes/newlines, equal row widths, explicit working status, empty rosters, null-versus-zero marks, Unicode preservation and neutralization of dangerous spreadsheet formula prefixes.
- PostgreSQL checks reject examiner/candidate access, invalid formats and missing examinations; verify attachment/type headers, all four enrolled candidates, report-reference audit metadata and the SHA-256 of the exact response text; exclude answer keys/option content from station reports; and force an audit failure to verify that no CSV attachment is served. Dual Procedure exports contain separate 75% and 100% examiner rows without private checklist calculations.
- Browser coverage downloads both summary and station files through the Results controls, saves them under ignored work/, reads their actual CSV contents and verifies working status, candidate identity, separate Procedure/Question rows and no answer key. Existing result search/details/mobile and examination workflows pass.
- The updated synthetic Results screenshot was visually inspected. Report buttons, full-roster explanation and confirmation text are readable without observed clipping in the tested desktop layout. Comprehensive device/accessibility acceptance remains pending.
- The preview was updated without a migration or mark changes. Health returned HTTP 200; an anonymous report POST returned HTTP 401.

See [RESULT_REPORTS.md](RESULT_REPORTS.md). These are unpublished working CSV reports. Overall weighting, dual moderation, attendance eligibility, final approval/publication, PDF/XLSX and institutional/load/security/recovery acceptance remain unfinished. This remains a development release.


## Release 0.11 - 23 October 2026

The full PostgreSQL/unit/browser run passed **21 tests, 0 failed, 0 skipped**, exit 0 (`work/results-tests.log`, ignored). The disposable database shut down cleanly. Type checking passed. The final complete build passed, exit 0, including API compilation, frontend type checking and four generated pages, with `CAOSCE_BUILD_DIR=.next-results-serial`, `CAOSCE_SINGLE_WORKER_BUILD=true` and `UV_THREADPOOL_SIZE=1` (`work/results-build.log`).

- Projection tests distinguish missing marks from legitimate zero scores, preserve separate 75%/100% dual Procedure submissions, retain critical-review and moderation flags, use candidate snapshots, reject completeness for unopened/cancelled attempts and identify legacy ungraded questions.
- PostgreSQL delivery tests verify administrative access, examiner/candidate denial, missing-examination handling, four initially missing Question scores becoming four complete candidates, expected maxima, zero/full-credit totals, no answer-key/option disclosure and explicit unofficial status.
- PostgreSQL assessment tests verify two separate submitted Procedure percentages, critical flag, required dual count and no raw checklist entries in the overview. The Procedure-only case is complete without requiring a candidate computer session.
- Browser coverage opens Results after completing both station types, verifies automatic Question totals and complete counts, expands examiner/checklist and Question marks, searches for a missing candidate, restores the list and checks mobile overflow. Existing registration, marking, draft recovery, MCQ scoring and delivery checks remain included.
- The synthetic Results screenshot was visually inspected: completion status, missing counts, candidate search and Question totals are readable without observed clipping in the tested desktop layout. This does not establish comprehensive accessibility/device acceptance.
- The existing preview API was restarted with the read-only Results module. Preview health returned HTTP 200 and anonymous overview access HTTP 401. No database migration or record replacement was required.

See [RESULTS_OVERVIEW.md](RESULTS_OVERVIEW.md). Official overall weighting, dual moderation, pass/fail approval, attendance eligibility, publication/export and institutional/load/security/recovery acceptance remain pending. This remains a development release.


## Release 0.10 - 23 October 2026

The final combined real-PostgreSQL/unit/browser run passed **20 tests, 0 failed, 0 skipped**, exit 0 (`work/mcq-final-tests.log`, ignored), and the temporary cluster stopped cleanly. The complete build passed, exit 0, with API compilation, frontend TypeScript checks and all four pages generated, using `CAOSCE_BUILD_DIR=.next-mcq-serial`, `CAOSCE_SINGLE_WORKER_BUILD=true` and `UV_THREADPOOL_SIZE=1` (`work/mcq-build.log`).

- New unit coverage validates exact-answer full-credit scoring, incorrect/blank zero scores, invalid selections, invalid keys and duplicate choices.
- PostgreSQL coverage creates an MCQ-only examination with its complete roster before opening. Correct, incorrect, unanswered and saved-correct-before-timeout cases produce the expected persisted scores. It checks private keys/hidden choices before start, correct-key omission while running, invalid option rejection, identical finish retry receipts with one score row, append-only automatic marks and rejection of manual review overrides. Existing legacy text response/review tests remain included. An early fixture inserted an unnormalized examination number directly into the database and failed its uppercase constraint; it was corrected to enrol all candidates through the API before opening.
- Browser coverage now authors four choices, correct key and available marks, completes a Procedure station without a student answer box, selects/saves/reloads an MCQ answer, retries a deliberately lost save acknowledgement, exercises timer pause/extension/resume, finishes and sees the software-calculated 5/5 in the staff review screen. Manual-score controls are absent for this answer. Existing examiner checklist/draft-recovery checks pass.
- The synthetic automatic-score screenshot was visually inspected: question, selected option and 5/5 result are readable with no observed clipping in the tested desktop layout. Candidate mobile overflow is checked in the browser workflow; comprehensive device/accessibility testing remains pending.
- Migration 008 applied to the existing preview through the normal checksum migrator; preview health returned HTTP 200. No existing station/revision/answer/review records were replaced.

See [AUTOMATIC_QUESTIONS.md](AUTOMATIC_QUESTIONS.md) for the single-choice, four-option, all-or-nothing rule and explicit legacy compatibility. Official overall aggregation/publication, question banks and institutional load/security/recovery acceptance remain pending. This remains a development release.


## Release 0.9 - 23 October 2026

The final combined PostgreSQL/unit/browser run passed **19 tests, 0 failed, 0 skipped**, exit 0 (`work/question-review-verified.log`, ignored). The disposable PostgreSQL cluster shut down cleanly.

- The delivery integration test now verifies review input bounds, omission of unfinished answers, examiner/candidate access denial, rejection of Procedure reviews, immutable original answers, save/replay receipt equality, receipt-content misuse, stale revisions, competing reviewers (one success/one conflict), descending revision history, private receipt fields, append-only review history and rollback when the associated audit write fails.
- The browser workflow reviews a finalized Question answer, records a proposed 8/10 with feedback, deliberately loses the save acknowledgement, retries without duplicating the revision, refreshes and confirms feedback persistence. Existing Procedure checklist, candidate delivery, encrypted recovery, timer and closing checks remain included. Two early runs exposed missing explicit accessible labels on the new selection controls and restored feedback field; these were fixed before the passing run. Refresh synchronization in the browser check was also made explicit.
- The synthetic Question-review screenshot was visually inspected: question, answer, score fields, feedback and history controls are readable in the tested desktop layout. This does not establish comprehensive accessibility/device acceptance.
- API/frontend type checking passed. Migration 007 was applied to the existing preview without replacing users, answers or checklist assessments. Preview health returned HTTP 200; anonymous Question-review access returned the expected HTTP 401.
- Initial release-build attempts compiled and type-checked but failed with Windows EPERM while creating generated segment subdirectories. The error also occurred with the alternate webpack compiler, indicating that switching compiler alone did not resolve it. The final complete build passed, exit 0, with all four pages generated, using `CAOSCE_BUILD_DIR=.next-review-serial`, `CAOSCE_SINGLE_WORKER_BUILD=true` and `UV_THREADPOOL_SIZE=1` (`work/question-review-build-serial.log`). Serializing filesystem worker operations resolved the observed failure for this run; the environment issue still warrants clean-target deployment verification.

See [QUESTION_REVIEWS.md](QUESTION_REVIEWS.md) for the administrative/provisional scope. Question reviews do not change Procedure checklist grading, official totals, pass/fail or published results. Final Question schemes, allocated markers, moderation, publication, offline reviews, load testing and institutional/security/recovery acceptance remain pending.


## Release 0.8 - 23 October 2026

- Full PostgreSQL/unit/browser run: **19 passed, 0 failed, 0 skipped**, exit 0 (`work/station-types-verification.log`, ignored). The real browser creates Procedure and Question stations, checks that Procedure has no answer editor, finishes the procedure period, then saves, retries a lost acknowledgement, reloads and finalizes the Question answer. Existing examiner marking, encrypted recovery and timer-control checks also pass.
- After adding Question-schema negative cases and a Question-only examination opening/readiness check, the database/unit run passed **18 tests, 0 failed, 1 browser skipped**, exit 0 (`work/station-types-final-tests.log`). It rejects Question examiner allocations/checklist previews, invalid prompts/checklists/weights, Procedure answer injection and Procedure SAVE requests; mixed Question/legacy break/Procedure sequencing, final-response immutability and timeout handling pass. No browser repetition was required for the additional API assertions and candidate heading/footer wording.
- API/frontend type check passed. Final complete build passed, exit 0, with API compilation, frontend type checking and all four generated pages, using `CAOSCE_BUILD_DIR=.next-station-types` and `CAOSCE_SINGLE_WORKER_BUILD=true` (`work/station-types-build-final.log`). An initial build reusing `.next-release` failed with Windows EPERM creating a generated folder; a fresh build directory succeeded. No source/database files were removed.
- Migration 006 applied to the existing preview database. Preview health and candidate page returned HTTP 200. Existing users, stations, revisions and attempts were retained. The synthetic candidate screenshot was inspected; controls were readable and unclipped in the tested desktop layout. The browser also checked mobile overflow.

See [STATION_TYPES.md](STATION_TYPES.md) for compatibility behavior. This remains a development release: Question answers are stored but ungraded, and staff question-answer review, question banks, final results, candidate offline drafts, institutional acceptance and load/security/recovery testing remain pending.


## Release 0.7 - 23 October 2026

The final combined real-PostgreSQL/unit/browser run passed **19 tests, 0 failed, 0 skipped**, exit 0. It includes the final timer confirmations, before/after audit fields and exact timeout-finish timestamps. The temporary PostgreSQL cluster shut down cleanly afterwards. The final production build passed, exit 0, including API compilation, frontend TypeScript checks, optimized compilation and generation of all four pages, using `CAOSCE_BUILD_DIR=.next-release` and the optional `CAOSCE_SINGLE_WORKER_BUILD=true` Windows workaround.

- New schema/input tests require identity/device confirmations, reject client-controlled timer fields and excessive responses, bound extensions and validate configurable session/access limits.
- The new PostgreSQL delivery test verifies frozen-setup admission, staff-only authority, code hashing/audit secrecy, separate candidate cookies and staff/candidate isolation, single-session replacement, serialized competing logins at a one-session limit, private snapshots/instruction disclosure, strict input, stale versions, identical concurrent request receipts, changed-body receipt misuse, paused save denial, frozen remaining time, idempotent extension, resume, before/after timing audit, audit-failure rollback, access revoke/reissue without attempt reset, lockout and verified reissue recovery, immutable finished responses/terminal attempts, rest-station early-finish denial, late-write rejection with committed timeout at the true deadline, unfinished-candidate marking-close rejection, idempotent terminal cancellation and admission expiry.
- The browser workflow now admits the existing synthetic candidate after staff identity/device confirmations, hides the one-time code before screenshots, signs in through the separate candidate page, starts a station, saves a response while deliberately losing its HTTP acknowledgement, safely retries and reloads that response, pauses/extends/resumes with confirmed staff actions, verifies paused inputs, checks mobile overflow, finalizes the assessed station and simulates a rest-station deadline in the temporary database. It verifies all stations finish and marking can then close. Existing registration, station, scoring, marking, manual recovery and encrypted device-draft workflows remain included.
- Candidate and Delivery screenshots with synthetic identities were visually inspected. No overlapping/clipped controls were found in the tested desktop layouts. Full browser/accessibility/device coverage remains pending.
- Migration 005 was applied to the existing preview database without replacing users or rosters. The refreshed preview returned HTTP 200 for the health endpoint and candidate page, and the expected HTTP 401 for an anonymous candidate-attempt request. Test data and private candidate codes were not inserted into the preview.

An early full run passed 19/19. A later rerun was interrupted when updating the preview configuration also restarted the separate Next.js browser-test server; the browser received ERR_CONNECTION_REFUSED during reload. The run was repeated after configuration changes finished, then repeated for the final timer-audit/confirmation safeguards and passed 19/19. A later production build compiled/type-checked but Windows returned EPERM creating a generated candidate-segment folder; pre-creating folders and a fresh build-output directory did not reliably resolve it. A documented optional single-worker static-generation mode then passed the complete build; normal build parallelism remains the default. No source or database records were deleted.

Remaining limitations: staff device/identity approval is attestation, not hardware or biometric enforcement; candidate text requires explicit online saves and does not yet use encrypted offline recovery. Question-bank/answer-type delivery, examiner review of candidate text, automatic grading, coordinated circuits/global clocks, attendance, reset/restart/amendment workflows, final results/publication, load testing and institutional/security/backup/clock-recovery acceptance remain pending. The 25 concurrent candidate-session and eight-hour code defaults are configurable limits, not measured capacity. This release is not ready for real examinations.

## Release 0.6 - 23 October 2026

Opt-in automatic encrypted IndexedDB drafts, password unlock after refresh, foreground reconnect sync and local cross-tab conflict checks were implemented. The final production build passed, exit 0, including NestJS compilation, Next.js type checking, optimized compilation and static generation with `CAOSCE_BUILD_DIR=.next-auto-drafts-build`.

Three new device-vault tests passed, covering ciphertext-only storage, random encryption, wrong passwords, tampered content, identity namespaces, key locking, serialized writes, competing writers, safe clear/delete, delete/recreate generation protection, simulated storage quota failure and preservation of pending request bodies/UUIDs. The final combined PostgreSQL/unit/browser rerun passed **17 tests, 0 failed, 0 skipped**, exit 0, including the final rejection/lock-handling changes. The temporary PostgreSQL cluster shut down cleanly afterwards.

The expanded browser test uses actual IndexedDB and PostgreSQL. It verifies saving with browser connectivity disabled, password unlock after online refresh, review before restoring, reconnect draft sync, server-confirmed payload cleanup, lost-response receipt recovery without a duplicate revision, competing browser tabs, newer server record protection, stale-copy review/refusal, explicit device deletion, and recovery of a committed submission without automatic POST retries. A request counter checks the submission is retried only after the explicit button action. The new controls are checked for mobile overflow; the synthetic desktop screenshot was visually inspected with no overlapping or clipped controls found.

The additional tests first exposed a Playwright convenience-context limitation when creating a second tab; the test now explicitly creates a browser context. They then revealed that a known rejected server request could remain labelled as uncertain in the device copy until its next delayed local write. The client now persists the unsent draft without the pending request after a definitive rejection, before enabling navigation controls. A controller-identity guard also prevents an already-running local save from starting automatic sync after the user locks/leaves that copy. Final build includes these changes. No PostgreSQL schema changes or new dependencies were needed.

Tests use synthetic records in a temporary PostgreSQL cluster, separate from preview data. Local preview health returned HTTP 200. No sample assessment data was inserted into the preview. Full offline app loading, managed-device enforcement/idle key expiry, institutional retention and security acceptance, background queues and full conflict merging remain pending. Candidate delivery, timers, moderation/final results and load verification also remain outstanding. These checks do not establish production readiness.

## Release 0.5 — 23 October 2026

Manual encrypted recovery files were added for a loaded examiner marking screen. The production build passed, exit 0, including API compilation, frontend type checking and static generation. A Windows EPERM creating the generated `_not-found` directory required creating that directory explicitly and rerunning; no source or database data was removed.

Three new recovery tests passed: randomized authenticated encryption and round trips; rejection of wrong passwords, tampered/unknown/oversized/invalid files; account/server/candidate/checklist binding; stale/locked-record rejection; score/comment validation; and preservation of the exact pending request after a server commit. The final combined PostgreSQL/unit/browser run passed **14 tests, 0 failed, 0 skipped**, exit 0. The temporary PostgreSQL cluster shut down cleanly afterwards. The synthetic recovery screenshot was visually inspected with no overlapping or clipped controls in the tested desktop layout.

The expanded browser workflow downloads a recovery copy with the browser connection disabled, reloads online, rejects an incorrect password, restores unsent scores/comments, then downloads and restores a request that committed but lost its HTTP response and verifies the original receipt can be retried without advancing revision twice. It also retains the prior setup, marking, submission, closure and mobile checks.

The first full run was blocked by local socket EACCES under restricted network access. Explicit network access was granted before retry. Early browser attempts exposed an incorrectly encoded test-only station label; the selector was corrected. Preview health returned HTTP 200. The tests use synthetic data and a temporary PostgreSQL database separate from the preview.

Limits: recovery files require an explicit download and a separate password; the examiner must confirm the download succeeded. There is no automatic save, offline app reload, background sync, central file revocation/deletion or password reset. Restore requires online authenticated context; changed ordinary drafts are refused rather than merged. Full offline operation, institutional device/retention policy, security review, candidate delivery/timers, moderation/final results and load verification remain pending. This is not production readiness evidence.

## Release 0.4 — 23 October 2026

The final combined PostgreSQL/unit/browser run passed **11 tests, none failed or skipped**, exit 0, including the extended marking browser workflow. The temporary PostgreSQL cluster shut down cleanly afterwards.

- The new real-PostgreSQL assessment integration test checks unopened/paused/closed write rejection, opening configuration validation, administrative and examiner isolation, unassigned candidates/stations, disabled-account revocation, comment policy, score bounds/unknown/duplicate/fractional IDs, stale checklist and assessment versions, concurrent first-save retries, competing edits, immutable snapshots/submissions, failed-audit rollback, idempotency-key misuse, response replay while paused/closed, independent dual submissions, completion counts and incomplete-close rejection.
- The browser test now opens marking, saves a partial checklist with comments, deliberately commits a save and aborts its response, retries without incrementing the saved revision twice, reloads the page and recovers the saved draft, submits a complete checklist, checks the server-calculated 62.50% unpublished assessment and read-only fields, and closes marking as administrator. Mobile overflow checks and all earlier setup workflows remain included.
- Frontend/backend type checks passed. The final production build after the accessible textarea-label adjustments passed, exit 0, including Next.js optimized compilation/static generation and NestJS compilation.
- Synthetic marking screenshot was inspected: no overlapping/clipped controls were found in the tested desktop layout. Full accessibility and device coverage remain pending.
- The preview was restarted using its existing PostgreSQL directory and migration 004 applied. Internet package-registry and local preview health checks both returned HTTP 200. No real candidate data or sample assessment records were inserted into the preview by these tests.

Automatic command approval timed out during verification. The user explicitly authorized retrying the remaining local checks; commands then ran. The extended browser test initially exposed an ambiguous populated-textarea label lookup; explicit accessible labels were added and the browser flow passed on rerun.

Remaining limits: no candidate CBT delivery, authoritative timers, autosave, encrypted offline drafts, amendments/reopening, independent-mark moderation, overall results/publication, backup restore drill, penetration/security assessment, full browser/accessibility/device coverage, or 25-examiner/candidate load verification. Tests verify the implemented slice and do not establish production readiness.

## Release 0.3 — 23 October 2026

Final combined test run on Windows x64, Node 24.19.0 and real PostgreSQL 17.10: **10 tests passed, 0 failed, 0 skipped**, exit 0. The runner used a dedicated disposable database on the local PostgreSQL server, separate from preview records; it removed the test database afterwards.

- Three new scoring/schema tests verify exact weighted fractions, half-up rounding (including 3.125% → 3.13%), criterion-order/common-weight invariance, critical-fail thresholds, and rejection of malformed/rest-station configurations, duplicate/missing/unknown/fractional/out-of-range scores.
- The new PostgreSQL station integration test verifies duplicate code/sequence rejection, version conflicts and concurrent edits, criterion-ID ownership, immutable revision snapshots, score-preview access/version checks, examiner isolation, SINGLE/DUAL allocation limits including a concurrent last-slot race, rest-station restrictions, parent-unassignment revocation, account eligibility, configuration blockers, archive/reactivation, non-draft protection and transactional rollback on audit failure.
- The existing browser test now also creates an assessed station with two criteria, allocates an examiner, verifies a 75% preview with a critical-fail flag, edits the station, views its revision history, adds a rest station, verifies configuration checks and confirms assigned-station instructions after examiner sign-in. Mobile navigation and overflow checks remain included. Synthetic station screenshot saved for visual inspection.
- Existing authentication, examination and people integration/unit tests passed unchanged.
- Frontend/backend type checks passed. Final production build passed with `CAOSCE_BUILD_DIR=.next-station-build` after the Windows export-directory retry. Browser screenshot was visually inspected; no overlapping or clipped controls were found in the tested layout.
- Live preview migration 003 was applied without replacing existing users, candidates or examination drafts.

One build attempt compiled/type-checked but failed creating a Next.js export directory because Windows returned EPERM. The directory was created explicitly and the build retried. No source or database data was deleted.

This verification does not establish production readiness. Official assessment entry, secure offline drafts, candidate identity verification, delivery/timers/circuits, overall results, backup restoration, 25-examiner/candidate load targets and full security/accessibility/device coverage remain unimplemented or unverified. CI changes are authored but not run on GitHub.

## Foundation and registration historical evidence

Foundation verified locally on 22 October 2026 (Africa/Lagos), Windows x64, Node 24.19.0, npm 11.17.0 and real PostgreSQL 17.10. Release 0.2 verification on 23 October 2026 is recorded below.

| Check | Actual outcome |
|---|---|
| Dependency install | Passed after replacing workspace symlinks with one root dependency installation and a shallow layout |
| `npm run typecheck` | Passed for frontend and backend |
| `npm run build` | Passed: NestJS compilation and Next.js optimized production build |
| Unit tests | 3 passed: salted password verification, permission defaults, configuration validation |
| `npm run test:postgres` | Passed, exit 0; all 4 tests passed, none skipped; database gracefully shut down |
| `npm audit --omit=dev --audit-level=high` | Passed; 0 reported vulnerabilities at verification time |

The PostgreSQL integration test includes applying migrations twice, anonymous denial, untrusted-origin denial, invalid credentials, staff login, secure cookie attributes, examiner register denial, rejection of client-controlled status, persistent dual-marking examination creation, append-only audit enforcement, rollback of examination creation when audit insertion fails, persistence after closing/recreating the Nest application, session expiry, logout revocation and account lockout after five failed logins.

Earlier attempts found a missing direct Express dependency and Windows helper cleanup problems. Both were corrected; the final database test command completed successfully. The temporary test clusters contain generated accounts only and are excluded from Git. Docker's engine was stopped, so Compose itself was not exercised.

Limits: no browser-driven end-to-end or visual/accessibility verification, deployment/TLS verification, backup restore, security penetration test, 25-examiner load test or candidate capacity test was performed. CI workflow was authored but has not run on GitHub. A dependency audit is not a full security review. Offline drafts, examination delivery and scoring are not implemented and were not tested.

## Release 0.2 — 23 October 2026

Final combined run: **6 tests passed, 0 failed, 0 skipped**, exit code 0. The real PostgreSQL test cluster shut down cleanly after the browser, integration and unit tests completed.

- Frontend/backend type checks passed.
- Production build passed with `CAOSCE_BUILD_DIR=.next-buildcheck`, keeping the running preview separate.
- Three unit tests and both PostgreSQL integration tests passed. The new test covers case-insensitive matriculation/username uniqueness, unknown-field/role injection, malformed inputs, stale candidate edits, programme/session mismatches, concurrent allocation of the last roster place, assignment removal/reactivation, inactive candidates/examiners, examiner-only visibility, prevention of administrator deactivation through examiner endpoints, session revocation and frozen non-draft assignments. Audit payloads were checked for password leakage.
- A real headless Chrome browser workflow passed: administrator login, examination creation, candidate registration/search, examiner registration, both assignments, mobile navigation/no horizontal overflow at 390px, logout and assigned-examination visibility after examiner login. A screenshot containing synthetic records was inspected for layout.
- The live local preview was migrated without replacing existing users/examination drafts, and the new candidate API was checked through the Next.js proxy (HTTP 200).
- Package installation reported zero known dependency vulnerabilities at this check.

Earlier browser attempts failed to start Edge in the managed environment and exposed ambiguous select labels in the test. The final test uses Chrome with a workspace-local temporary profile and explicit accessible selector labels. The database helper now selects an operating-system-assigned free port, avoiding a Windows reserved-port failure, and explicitly preserves failing test exit codes after cleanup.

Pending: full accessibility audit, other browsers/tablets, full load testing (including 25 examiners and agreed candidate concurrency), production deployment/security review and backup restore. Browser checks cover this slice only. No exam delivery, scoring or offline functionality is implemented or claimed. The extended CI workflow is authored but has not been executed on GitHub.
