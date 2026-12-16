# Architecture and decision record

Release 0.13 adopts the user-clarified [examiner-pool, one-final-grading model and weighted 50% result rules](RESULT_SHEETS.md), with coloured statistics and branded PDF sheets. Earlier dual-grading/combination and unavailable-PDF descriptions are historical.

## Source and scope

The uploaded `Pasted text(1).txt` master specification was recovered and reviewed on 22 October 2026. It requires the complete system, including all operational, reporting, security and reliability modules. Implementation phases do not remove those requirements. The referenced chat confirms design approval and the decisions repeated in the current request; assistant blueprint/design content resolves only to reference markers, so its detailed contents could not be recovered. This implementation records its own decisions explicitly instead of claiming those missing details were inspected.

## Deployment boundary

Local-first means an institutional server on the LAN is the system of record, with no cloud identity or database dependency. Next.js presents the interface and forwards API requests to a NestJS modular monolith on the same host. PostgreSQL owns durable state. Internet is needed for initial dependency/image retrieval, not for these application workflows. A future cloud deployment can use the same boundaries.

Current modules include identity/security, database/migrations, examinations/configuration, registration/assignments, stations/checklists, examiner assessments, candidate admission/delivery and audit. These have dedicated source boundaries in the NestJS modular monolith. All official scoring and timer calculations belong on the server.

## Configurable decisions

| Decision | Current value | Meaning |
|---|---|---|
| Examination delivery | Primarily computer based | Individual timed instruction/text-response stations implemented; question-bank/circuit delivery pending |
| Concurrent examiners | Up to 25 | Required load-test target, not yet verified |
| Marking | SINGLE or DUAL per examination | Independent examiner assessments and deterministic station scoring implemented; moderation/overall aggregation pending |
| Candidate capacity | 100, configurable 1–5000 | Planning metadata; not an admission control or load capacity claim |
| Device policy | MANAGED_ONLY, alternative INVIGILATOR_APPROVED | Staff approval recorded under the configured policy; automatic device enforcement pending |
| Navigation | SEQUENTIAL, alternative FREE_WITHIN_STATION | Sequential stations implemented; question-level free navigation awaits question-bank delivery |
| Offline | Secure drafts during Wi-Fi outages | Opt-in encrypted IndexedDB drafts and manual recovery files implemented; full offline app loading remains pending |

Examinations are created in DRAFT. Marking OPEN validates rosters, station configuration and allocations, then freezes setup. Candidate admission follows through the separate Delivery workflow. Marking pause/resume does not pause candidate clocks. Marking closure requires completed examiner assessments and finished/cancelled started candidate attempts. Approval, publication, destructive resets and historical amendments remain pending.

## Security and data model

Users own sessions; programme records own examination configurations; examination creation references its actor. Sensitive writes append audit events in the same transaction. Session tokens and plaintext passwords are never stored. SQL is parameterized. Input schemas reject unknown fields, including attempts to set status/creator. Role selection cannot elevate privileges. All API responses are marked no-store. TLS is mandatory before real LAN use; production startup rejects insecure cookie configuration.

SUPER_ADMIN and EXAM_ADMIN manage the implemented setup/marking/delivery workflows centrally across both programmes; only SUPER_ADMIN reads audit records. Programme-scoped administrative grants and broader account management remain pending. Examiners see only assigned station/candidate assessments. Candidates use a separate session namespace scoped to their admitted examination/enrolment and attempt.

## Offline design target and remaining scope

Release 0.6 implements opt-in browser IndexedDB encrypted drafts scoped to identity, application origin, station, candidate and checklist/assessment versions; see AUTOMATIC_DRAFTS.md. Full offline application loading, managed-device enforcement and unattended synchronization remain pending. Finalize the key lifecycle and approved device controls before shipping. Synchronization must include revision checks and idempotency keys; expired/revoked assignments or conflicting revisions require explicit resolution, never last-write-wins score replacement. Submission is server-authoritative; offline submission must never appear officially complete. Test outage/reconnect, refresh, logout, shared devices, clock changes, revocation and conflicts.

## Next implementation sequence

Release 0.4 update, 23 October 2026: [examiner assessments and marking controls](ASSESSMENTS.md) now adds private server drafts, immutable individual submissions, frozen candidate/checklist snapshots, idempotent retries and controlled marking lifecycle transitions. The exact scoring engine is shared by preview and submitted station calculations; no final-result aggregation/moderation policy is assumed. Candidate delivery, identity/admission, circuits/timing and secure offline synchronization remain separate pending dependencies.

Release 0.3 update, 23 October 2026: [station setup and checklists](STATIONS.md) now supports assessed/rest stations, immutable configuration history, allocation limits and assigned-station instructions. The deterministic scoring engine is exposed only for administrator previews; candidate marking, moderation and official results are still pending. Activation, candidate verification, circuits/rotations and authoritative timing are the next delivery dependencies. None of these updates remove the original full-system requirements.

Update, 23 October 2026: [registration and assignments](REGISTRATION.md) now implements candidate profiles, examiner accounts, draft rosters and examiner assignment visibility. Station setup is the next dependency. Candidate capacity now enforces roster size and remains unrelated to load-test capacity. See the updated readiness checklist for incomplete account and registration features.

1. Candidate/examiner administration, verification, examination assignments and account lifecycle.
2. Stations, immutable checklists and question-bank versions; import preview/validation.
3. Candidate delivery, circuits, admission/device checks, authoritative timers and administrator controls.
4. Examiner assessments, deterministic scoring, dual marking/moderation, encrypted offline drafts and reconciliation.
5. Viva/project components; review/approval/publication; branded PDF/Excel reports.
6. Live monitoring, settings, tested backup/restore, security review, accessibility/browser and load verification.

Each phase requires frontend/API integration, persistence, authorization, edge-case tests and updated readiness evidence.

Release 0.5 adds [manual encrypted recovery files](DRAFT_RECOVERY.md) as an incremental outage-recovery mechanism. It does not replace the automatic IndexedDB/device-key lifecycle design target above. Online restore enforces identity, checklist and record versions; uncertain writes retain their original idempotency receipts. No database changes are required.

Release 0.6 adds [automatic device drafts](AUTOMATIC_DRAFTS.md), password unlock after refresh, foreground draft sync, exact pending receipt persistence and generation/revision checks across tabs. Submissions remain explicit and server authoritative; restore pauses for review. The application still requires a connection to reopen. No PostgreSQL migration or permanent device-policy decision is introduced.

Release 0.7 adds [candidate admission and individual station delivery](CANDIDATE_DELIVERY.md): a separate credential/session namespace, frozen candidate-only snapshots, persisted server deadlines, sequential text-response stations and versioned/idempotent actions. Candidate clocks are independent of marking pause/resume. Unfinished candidate attempts now block marking closure. The 25 candidate-session/eight-hour access defaults are configurable and do not claim measured capacity. Device approval is recorded staff attestation; full question-bank delivery, device enforcement, candidate offline recovery and coordinated circuits remain pending.

## Release 0.14: Question bank

See [Question bank](QUESTION_BANK.md) for administrative routes, immutable revisions, optimistic updates, audit transactions and station-copy provenance. Bank changes do not propagate into examination copies.
