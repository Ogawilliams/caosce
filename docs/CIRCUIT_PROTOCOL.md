> Release 0.22 adds [paired station-browser enforcement and supervised candidate hand-off](STATION_PAIRING.md). Earlier pairing-gap statements are historical; hardware attestation, mid-run replacement and complete offline delivery remain pending.

> Release 0.21 adds [candidate station movement guidance](STATION_MOVEMENT.md) from the frozen route. Expired question content disappears locally; physical laptop pairing remains pending.

> Release 0.20 adds [coordinated logical team starts](TEAM_STARTS.md). Planned candidates start together at distinct saved offsets; standalone attempts still start at station 1. Physical laptop pairing/hand-off remain pending. Historical release boundaries below are superseded where stated.

> Release 0.19 adds [saved team rotation plans](TEAM_PLANS.md), a preparatory schedule. Runtime attempts still start at station 1; team start and laptop binding remain pending.

> Release 0.18.1 adds [encrypted candidate device recovery](CANDIDATE_RECOVERY.md). This improves crash/reload recovery before cutoff; full offline next-station operation, late offline time attestation and physical team hand-off remain incomplete.

# Six-station CAOSCE protocol correction - 0.18

The human user's explicit correction supersedes earlier generic examination configuration, variable station counts/durations, manual candidate Finish and pause/extension behavior. The previous code was not hardcoded to twelve stations: it allowed arbitrary counts and durations and waited for a separate Start at every station. That was incompatible with the requested examination.

## Mandatory logical circuit

| Station | Type | Scoring | Duration |
|---|---|---|---|
| 1 | Procedure | Examiner checklist | 10 minutes |
| 2 | Question | Automatic CBT | 10 minutes |
| 3 | Procedure | Examiner checklist | 10 minutes |
| 4 | Question | Automatic CBT | 10 minutes |
| 5 | Procedure | Examiner checklist | 10 minutes |
| 6 | Question | Automatic CBT | 10 minutes |

Total: 3 Procedure + 3 Question stations, 600 seconds each, 3,600 seconds overall. Rest stations, positions above six, wrong parity and other durations are rejected for new active station configuration. Drafts can be incomplete, but marking cannot open or resume until all six active positions and the required checklist/examiner/CBT keys exist. Candidate navigation is sequential. Archived incompatible configuration is retained for audit, not rewritten.

One initial Start begins the circuit. The server finalizes each station at its deadline, automatically scores the retained Question response and starts the following station using the previous deadline plus 600 seconds. It never uses reconnection time as the new start. Expiry catches up across multiple missed boundaries. The sixth expiry ends the attempt; no further Start, Save or backward-position request is accepted. Candidate Finish and individual Pause/Resume/Extend actions are rejected. Cancellation remains an explicit administrative action. A background server sweep materializes due transitions even without a candidate request; write-time expiry and a conditional deadline check reject late responses independently of that sweep.

Old incompatible active examinations/attempt snapshots are blocked for review. Existing marks and history are not silently converted. Correct an unopened draft or create a replacement examination for incompatible frozen setup. Results/history remain reviewable.

## Browser behavior

The local countdown uses monotonic elapsed time, with elapsed wall time as a conservative fallback. Network round-trip time is deducted on synchronization. At zero, answer inputs lock locally and the interface instructs the candidate to move; reconnection/polling automatically restores the server's current station. The server always remains authoritative. Online candidate answers autosave every two seconds, and pending requests retry using the same operation ID. Examiner drafts also autosave/retry every two seconds; the existing optional encrypted device vault provides local examiner draft recovery when explicitly configured and unlocked.

Context menus, clipboard copy/cut/paste, drops and selected navigation shortcuts are blocked while an attempt is active. Visibility changes warn that the timer continues. **An ordinary web page cannot prevent operating-system/browser tab or application switching. Managed OS/browser kiosk mode is required; JavaScript is not represented as full lockdown.**

## Wired LAN deployment contract

The design target is a single central server on a wired Ethernet LAN, with each team using six station laptops. Plan at least 24 laptops at the centre plus backups as requested by the user. This is an institutional inventory requirement, not a newly verified Council circular quotation. Examiners face the centre stage and candidates back it; interfaces keep procedure grading checklist based.

Keep frontend, API, PostgreSQL, fonts and report assets on the central server. The API may stay loopback-only behind a LAN-facing HTTPS frontend/reverse proxy. Set APP_ORIGIN to that server's trusted HTTPS origin, use secure cookies, a trusted certificate on the managed laptops, wired switching, time synchronization and UPS protection. No internet or Wi-Fi dependency is required by the runtime. Actual wired hardware deployment, kiosk policies and station-device/team admission must be acceptance tested.

## Explicit remaining limits - do not claim complete NMCN deployment

- Candidate encrypted device recovery is implemented for the same attempt/station before its original cutoff, with private-code unlock and server validation after reload. It does not provide offline application loading or late offline answer acceptance. Unsynced answers reaching the server after a cutoff are rejected; client timestamps are not trusted to bypass a deadline. Full offline delivery and acceptance testing remain required.
- Offline application loading and safely supplying a newly reached Question station while the server is unreachable are not complete. During an outage the current timer locks and the UI instructs movement; unavailable next-station content cannot be fabricated.
- Saved team plans, coordinated starts, paired candidate-browser enforcement and supervised sign-out/re-login hand-off are implemented. Hardware attestation, examiner station occupancy, mid-run replacement and physical wave scheduling remain incomplete; centre acceptance is still required.
- Question stations currently support one four-option MCQ; multi-question CBT stations and institution-approved item counts remain separate work.
- Examiner encrypted local drafts require the device-vault preflight; no universal zero-loss crash guarantee is claimed. Kiosk enforcement, LAN load, device coverage and disaster recovery remain unverified.

No unrelated new feature work should proceed until these core operational gaps are resolved and accepted. The supplied protocol is the implementation authority for this correction. The official NMCN circular index was consulted (https://nmcn.gov.ng/circulars.html), but no current primary six-station circular was located there; this release does not assert independent Council certification.

## Test migration

The old variable-station/manual-finish browser and pause/extension delivery scenarios are preserved in `tests/history` as historical source, outside the runnable test glob. Their behavior is intentionally forbidden now. Their replacement, `tests/circuit.test.ts`, tests the fixed protocol and real browser reconnect/expiry flow. Existing unit/report/security/import tests remain runnable; station/checklist fixtures were updated to use valid positions and 600-second durations. Historical broad admin UI coverage has not been claimed as newly revalidated by the focused candidate browser test.

## Local concurrent examiner evidence

The repeatable 25-examiner API/database burst test checks independent autosaves, duplicate receipts, private drafts and a 25-way race with one final grade. See [EXAMINER_CONCURRENCY.md](EXAMINER_CONCURRENCY.md). It does not establish physical wired-LAN, sixty-minute sustained-load or candidate CBT capacity.
