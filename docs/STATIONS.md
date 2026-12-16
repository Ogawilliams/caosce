# Stations and checklists — release 0.3

Release 0.13 adopts the user-clarified [examiner-pool, one-final-grading model and weighted 50% result rules](RESULT_SHEETS.md), with coloured statistics and branded PDF sheets. Earlier dual-grading/combination and unavailable-PDF descriptions are historical.

Current station types and compatibility rules: [STATION_TYPES.md](STATION_TYPES.md). Release 0.8 distinguishes Procedure checklist marking from Question written responses; earlier ASSESSED/rest descriptions below are historical.

Release 0.4 adds examiner assessment saves and controlled opening of marking; see [ASSESSMENTS.md](ASSESSMENTS.md). The station configuration rules below continue to apply, while descriptions of unavailable assessment functionality are historical to release 0.3.

Migration 003 adds stations, current criteria, immutable station revisions and examiner allocations. Migrations 001/002 remain unchanged. This release does not activate examinations or store official candidate assessments.

## Configuration rules

Administrators with `station:manage` can create/edit stations only in DRAFT examinations. Both administrative roles have this permission across the two programmes. Each station has an examination-scoped code, name, sequence number, duration, competencies, separate candidate/examiner instructions, relative overall weight, active flag and version.

- Codes normalize to uppercase, allow letters/digits/hyphens/underscores and remain reserved after archiving.
- Active sequence positions are unique per examination (1–1000). Conflicts return 409; bulk resequencing and circuits remain pending.
- Duration is 30–7200 seconds; the UI default is 300. This configures duration, not a running timer.
- ASSESSED stations require 1–100 criteria and an integer weight of 1–10000. REST stations have zero weight, no criteria and no examiner allocations.
- Archiving increments the version, retains history and revokes allocations. Reactivation does not restore allocations. Instructions can remain blank while drafting.
- The API retains its 32 KiB total JSON request limit. Individual field limits do not override that aggregate byte limit; very long checklists/instructions may need shorter text in this release. Bulk import remains pending.

Criteria support BINARY (0/1) and RATING (whole numbers from zero to a configured maximum of 1–1000), with integer relative weights of 1–10000. Weights need not sum to 100. An optional critical-fail criterion flags failure at or below its inclusive threshold, default zero. The threshold must be below the maximum score.

## Integrity and access

Configuration writes, complete checklist replacement, immutable revisions and audit events share one transaction. Edits require the expected version. Examination-row locking serializes conflicting edits and allocation counts. Existing criterion IDs must belong to that station; new IDs come from the server. Current draft criteria may change, while previous configurations remain readable. A trigger rejects revision UPDATE/DELETE. Infrastructure owners remain outside that protection. History viewing never restores or overwrites the current configuration.

Allocations require active examiner accounts and active examination-wide assignments. SINGLE permits one allocated examiner per assessed station; DUAL permits two. An allocated examiner with a disabled account still occupies the slot, avoiding over-allocation after reactivation. Remove their allocation explicitly before replacement.

Unassigning an examiner from the examination also revokes their station allocations transactionally. Reassigning the examination does not restore old station access. Examiner station reads require a valid active-account session, an active station, and both active assignment relationships. Only their allocated station instructions/checklists are returned, without other examiners' identities. Candidate access and administrative access by examiners remain denied.

Configuration revision documents omit examiner allocations; allocation changes have separate audit events. No current criteria can be changed after an examination leaves DRAFT. Immutable snapshot storage does not yet implement a reusable question bank or an official assessment snapshot/submission workflow.

## Scoring preview

The administrator-only score-preview endpoint accepts `{version,scores:[{criterionId,score}]}` with exactly one integer score per current criterion. Missing, duplicate, unknown, fractional and out-of-range values fail. Stale versions return 409. Rest stations cannot be scored.

Formula: `100 × sum((score / maximum) × criterionWeight) / sum(criterionWeight)`. The engine uses exact BigInt rational arithmetic, then half-up rounding to a percentage basis point (0.01%). Criterion order and common scaling of weights do not change the result. Station weight is reserved for later overall aggregation and does not multiply this within-station percentage.

The response includes `official:false`, station version, percentage, basis points and critical-fail flags. A 75% calculation with a critical failure stays 75% plus a separate failure flag, not an official pass/fail result. No candidate score, approval or publication is saved. Preview inputs exist only in component memory and have no autosave/offline guarantees.

## Configuration check

The read-only station-readiness endpoint reports station count, summed sequential durations and blockers: no active assessed station, missing checklist, no assigned candidates, inactive roster candidates, or an incorrect count of eligible active examiners. A repeatable-read PostgreSQL transaction keeps the report consistent. Passing the checks still returns `deliveryAvailable:false`; activation, identity verification, circuits, rotation timing, candidate delivery and result workflows remain unavailable. Summed duration is not a parallel-circuit schedule.

## Endpoints

Routes are under `/api`; writes require the existing matching-Origin and session checks.

| Method/path | Access | Purpose |
|---|---|---|
| GET /examinations/:id/stations | station:manage | Active and archived station configurations |
| POST /examinations/:id/stations | station:manage | Create station and checklist |
| PATCH /stations/:id | station:manage | Replace draft configuration with expected version/active flag |
| GET /stations/:id/revisions | station:manage | Immutable historical configurations |
| POST /stations/:id/examiners | station:manage | Allocate `{examinerId}` within marking-mode limit |
| DELETE /stations/:id/examiners/:examinerId | station:manage | Soft-revoke station allocation |
| POST /stations/:id/score-preview | station:manage | Explicitly unofficial score calculation |
| GET /examinations/:id/station-readiness | station:manage | Configuration-only report, no activation |
| GET /examiner/stations | EXAMINER only | Own allocated active station instructions/checklists |

Least-privilege runtime grants additionally require SELECT/INSERT/UPDATE on stations and station_examiner_assignments, SELECT/INSERT/DELETE on current station_criteria, and SELECT/INSERT on station_revisions. Do not grant revision UPDATE/DELETE/TRUNCATE or migration-owner powers. Cross-table eligibility and allocation counts are enforced inside serialized application transactions.

## Still pending

Reusable question banks, checklist import/export, circuits/rotations, pass-mark policy, official assessments, independent dual marks, moderation, controlled amendments, final aggregation, secure offline drafts and candidate delivery. Decimal-point scales and historical restoration require future implementation. The 25-examiner load target and full accessibility/device testing remain unmet.

## Release 0.14.1: separate creation and configuration

Draft Procedure stations may now be persisted with an empty checklist and no examiner allocation. The creation form only creates station details; checklist editing and examiner assignments are under Station configuration. Readiness and marking-open validation require a completed checklist and eligible examiner before use. Existing stations, checklist history and marks are preserved; no database migration is required.
