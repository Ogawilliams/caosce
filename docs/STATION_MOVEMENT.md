# Candidate station movement guidance - 0.21

The candidate screen shows the physical starting/current station, its type and the next scheduled station from the attempt's frozen route. Six non-interactive tiles display visit order and finalized/current/upcoming states. A planned offset is preserved, including Station 6 to Station 1. Tiles provide orientation; they are not navigation controls and do not reopen stations or start timers.

At the local ten-minute cutoff, the old prompt, answer choices and response controls disappear. The countdown remains at zero, the current tile is marked Locked and the guidance identifies the next scheduled stop. Answer state and encrypted recovery follow the existing deadline rules; hiding the content does not submit an unsent answer, delete history or permit late writes.

During an outage, the label follows the last server-confirmed visit. It explicitly warns that the live schedule may have advanced and instructs the candidate to follow the invigilator and reconnect for current status. The UI does not invent an offline current station, reveal future questions or claim that the server waited. On reconnection, the authoritative current visit and route replace the old view. The final station gives completion-waiting guidance rather than suggesting a return to the first station. Finished/cancelled states do not provide a next destination.

## Data and implementation

Candidate attempt responses include `movement: {currentVisit, visits:[{visit,position,kind}]}`. Visit is internal order 1-6; position is the physical station number. The server projects only those fields from validated frozen snapshots. It does not include future prompts, station titles, choices, keys or candidate data in movement metadata. Legacy snapshots without actualPosition use their original visit position. Old stored operation receipts may lack movement metadata; the next status refresh supplies it.

The pure station-movement module is under the API source tree so the existing backend build root remains intact; it has no Node, framework or database imports and is safely shared with the frontend. API snapshot validation, absolute deadlines, automatic scoring, team starts and secure recovery rules remain unchanged. No database migration is needed.

## Limits

This is movement guidance, not physical occupancy enforcement or station-laptop pairing. It does not authenticate a candidate on the next laptop, transfer a browser session, unlock an expired device copy, enforce OS kiosk restrictions, load the application while offline or deliver new offline questions. The six-station, ten-minute-per-station, sixty-minute total model remains enforced; physical centre acceptance and complete offline operation remain unfinished.
