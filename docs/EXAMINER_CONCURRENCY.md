# Concurrent examiner verification

Run `npm run test:concurrency` from the repository root. The helper creates an isolated PostgreSQL cluster and synthetic users, examination, six alternating ten-minute stations and 26 candidates. It does not write to the preview or institution database. The test is also part of the default real-PostgreSQL suite and the existing CI test glob.

The fixture registers and signs in 25 different examiner accounts before the measured bursts. All 25 are allocated to one Procedure station; other Procedure stations have an examiner and Question stations have automatic answer keys. Marking opens through the real API readiness checks. Setup and password hashing are not included in the request timing measurements.

The measured workload is deliberately synchronized rather than paced:

- Three bursts of 25 independent draft saves, checking score and version isolation.
- Fifty simultaneous replays of previously saved operations, requiring identical receipt responses without extra versions.
- Twenty-five cross-examiner reads, requiring the other examiner's private draft to remain hidden.
- Fifty submission requests representing 25 finalizations plus exact simultaneous retries, requiring one result and audit event per candidate.
- Twenty-five examiners attempting the same ungraded candidate at the same Procedure station: exactly one finalization succeeds, 24 receive conflict responses, and only the winner's immutable score persists.

The JSON report in `work/examiner-concurrency-report.json` contains request counts, total burst duration and p50/p95/maximum completion latency. It contains no credentials, candidate names or database connection strings. It is an ignored local artifact; verification documentation records the actual observed result. Percentiles use nearest-rank selection and include request queueing, application work and HTTP completion.

## Boundaries

This is a localhost API/database integrity and burst-concurrency test. It does not emulate 25 physical laptops, wired switches, browsers, a whole sixty-minute exam, simultaneous candidate CBT, real-world interruptions or an institutional response-time target. No latency service-level guarantee is inferred. The configured database pool remains 15 connections: request concurrency need not equal connection count. A physical wired-LAN acceptance test with the actual server and devices remains required, together with kiosk, team/device hand-off and complete offline work.

The test adds no examination features and changes no scoring or deadline rules. Capacity evidence is limited to the workload described here.

## Observed local result - 23 October 2026

Final combined marking/concurrency run passed **2 tests, 0 failed, 0 skipped**, exit 0. API/frontend type checks passed. Windows x64, Node 24.19.0, PostgreSQL 17.10; existing pool limit 15, 25 authenticated examiner sessions. No production application code, database schema, scoring or timer changes were needed.

| Burst | Requests | p95 (ms) | Maximum (ms) |
|---|---:|---:|---:|
| autosave-1 | 25 | 622.47 | 625.48 |
| autosave-2 | 25 | 165.28 | 165.44 |
| duplicate-autosave-receipts | 50 | 266.62 | 274.23 |
| autosave-3 | 25 | 173.91 | 174.16 |
| private-draft-isolation | 25 | 133.41 | 134.64 |
| submit-and-lost-response-retry | 50 | 300.55 | 302.88 |
| same-candidate-finalization-race | 25 | 155.49 | 156.65 |

All independent final scores and owners were verified against persisted database rows. Twenty-five duplicate submission requests did not add duplicate final marks or audit events. In the separate shared-candidate race, one examiner succeeded and 24 were rejected with HTTP 409. These measured values are observations on this computer, not acceptance thresholds or guarantees.
