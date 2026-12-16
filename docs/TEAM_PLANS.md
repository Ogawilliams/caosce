> Release 0.22 adds requireStationPairing, enabled by default for new plans. Existing plans retain their logical mode. See [station pairing](STATION_PAIRING.md).

> Release 0.20 adds [coordinated logical team starts](TEAM_STARTS.md). The execution boundary below describes release 0.19; laptop pairing and physical hand-off remain pending.

# Team rotation planning - 0.19

In Delivery, select a draft examination and use Team rotation plans. Give the team a name, select up to six enrolled candidates in distinct starting-station slots and save. The table displays the station occupied in each of six ten-minute rotations. Odd stations are Procedure, even stations are Question. Each candidate visits stations cyclically from the planned offset (for example 6,1,2,3,4,5), covering all six without revisiting a station. Partial teams are allowed during planning and are visibly labelled; they are not an execution-ready wave.

Plans persist in PostgreSQL. Active team names are case-insensitively unique per examination. A candidate can appear in only one active plan for that examination. Plans may be edited or archived while the examination is an unopened draft; archived plans retain history and release candidates for a replacement plan. Restoring requires active enrolled candidates and rechecks conflicts. Final plans can be viewed after opening, but changing them is blocked.

Administrative permissions, same-origin protection and active staff sessions apply. Exam-level locking serializes membership/name conflicts and opening versus planning; version checks reject stale edits. Every successful change writes an append-only audit event containing the version and planned members in the same transaction. Audit failure rolls back the plan. Database triggers reject deletion, identity changes and missing version increments. An uncertain save retries the same plan identifier/body: if already committed, the version conflict prompts a refresh rather than creating another plan. This is not an idempotent receipt endpoint; refresh/review the saved plan after a conflict.

## API

- GET `/api/examinations/:examId/team-plans`: administrator-only plans, derived six-position routes, and `executionAvailable:true` for the coordinated logical start introduced in 0.20.
- PUT `/api/examinations/:examId/team-plans/:planId`: administrator-only creation/update; caller supplies UUID, `version` (0 to create), `name`, `active`, and 1-6 `members` containing `candidateId` and `startPosition` (1-6). Unknown fields, repeated candidate/start positions and invalid slots are rejected.

## Deliberate execution boundary

Saving or restoring a plan does not start, modify or reset any candidate attempt. Standalone circuits begin at station 1; newly created planned attempts use their saved starting offsets. No laptop pairing, timed group start, wave scheduler, physical hand-off, candidate transfer session or device access enforcement is introduced. Release 0.20 adds a separate Start team together action after opening and readiness checks; see TEAM_STARTS.md. Opening marking still uses existing six-station/checklist/key/examiner readiness checks; team plans are preparatory records and do not claim physical six-laptop execution readiness.

A roster can change while an examination is a draft. The plan is revalidated whenever saved/restored; a future execution controller must revalidate all current roster, station and device eligibility before starting. The UI labels missing roster members and does not invent replacement candidates. A prepared six-person table is a schedule, not proof that people/devices are present.

All station duration, deadline, score and encrypted recovery rules remain unchanged. Full wired-LAN/team execution, kiosk lockdown, complete offline delivery and institutional acceptance remain pending.
