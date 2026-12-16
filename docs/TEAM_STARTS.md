> Release 0.22 adds [paired candidate browsers and supervised hand-off](STATION_PAIRING.md). The remaining-boundary discussion below records release 0.20; mid-run device replacement, hardware attestation and complete offline operation are still pending.

# Coordinated team starts - 0.20

A complete saved team can now start together. Plan the six starting positions before opening the examination, then open marking using the existing six-station readiness checks. Admit all six candidates and have each sign in, unlock encrypted device saving and wait. New planned attempts have no individual Start button; the API also rejects individual Start. Candidate instructions and answer choices remain hidden before the shared start.

In Delivery, refresh team plans. Once all six prepared attempts are Ready, select Start team together and confirm that identities, starting positions and device saving are ready. The server revalidates the plan, active examination, six-station configuration, each frozen route, active enrolments/admissions and signed-in sessions covering the full hour. The visible Ready count is the number of prepared attempts, not proof of device readiness or valid future access; the start request performs those checks. Encrypted storage readiness is an invigilator confirmation, not a server-verified device attestation.

The start transaction updates all six attempts with one server start time and first deadline exactly ten minutes later. It writes six candidate audit events, one team audit event and an immutable run receipt. Any failure rolls the entire transaction back. Retrying the original operation UUID/body returns its original result; another start operation is rejected. A team cannot restart, reset time or reuse its plan for another wave. Prepare a separate team plan for each group.

## Visit order and physical station number

An attempt's internal position is visit order 1-6. Its immutable snapshot carries actualPosition, the physical station number. Candidates follow their planned offset cyclically: a candidate starting at Station 6 visits 6,1,2,3,4,5. Parity is enforced on the physical number: odd Procedure, even Question, including the 6-to-1 boundary. Every candidate visits each station once in 60 minutes. The server validates both the complete physical layout and the forward visit order; background expiry uses the same validation.

Automatic progression remains based on the preceding deadline plus ten minutes, even after a disconnected browser or delayed poll. The sixth boundary finishes the attempt. Question scores use the original station identity and answer key, rather than treating visit order as the physical station number. Existing standalone attempts retain their Station 1 start and original snapshots; no history is rotated or rewritten.

## API and migration

POST `/api/examinations/:examId/team-plans/:planId/start` requires an active administrative session, same-origin request, current plan version, operationId UUID, readyConfirmed:true and a 3-500 character reason. It returns planId, startedAt, firstDeadline and candidates:6. Replays are bound to the administrator, plan and original body. GET team plans includes prepared-attempt counts and saved run timing; executionAvailable:true refers to this coordinated logical start.

Migration 015 adds the immutable team-run receipt and a team link to candidate attempts; attempt identity protection includes that link. Existing attempts remain unlinked. Team assignment is frozen on first candidate sign-in after marking opens; plans cannot change after opening.

## Remaining operational boundary

This does not pair a physical laptop to a station, restrict a session to that laptop, transfer candidate sessions between station laptops, schedule later waves, or synchronize examiner checklist access with physical occupancy. Candidate browsers poll for the shared start, so network/poll delay consumes part of the same ten-minute window rather than adding time. Brief interruptions retain the existing local timer and encrypted-device recovery behavior. Managed kiosk enforcement, complete offline delivery, assisted physical hand-off and wired-LAN hardware acceptance remain unfinished. This is a coordinated logical circuit, not a completed six-laptop centre controller or production-readiness certification.

Existing attempts created before this release retain their original team link (normally none), snapshots and standalone start behavior; they are not silently adopted into a plan. Such attempts cannot participate in the new team-start transaction. Review these old records and prepare a replacement examination if a coordinated run is required; no reset, deletion or reassignment shortcut is supplied.
