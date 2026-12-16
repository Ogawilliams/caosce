# Paired station browsers and candidate hand-off - 0.23

New team plans require paired station browsers by default. Existing plans retain their prior logical mode; migration does not silently enforce a new device policy on an open examination. Before opening a draft, administrators may explicitly choose a logical preview without station enforcement. The mode is shown in Delivery and becomes fixed with the plan when the examination opens.

## Prepare the six stations

1. Save the six-candidate team plan with Require paired station browsers enabled.
2. In its Station laptop pairing section, give each station a laptop label and issue a pairing code.
3. On that station laptop, open the candidate page, expand Pair this station browser and enter the code. A code is single-use and expires after fifteen minutes. The administrator sees each station's pairing state after refreshing.
4. Pair all six, then open marking, admit the candidates and have each sign in at the correct starting station. Confirm encrypted saving and readiness before Start team together.

Pairing identifies a browser profile using a random server-issued credential, not a hardware fingerprint. Managed laptops, separate profiles, physical inventory and invigilator checks remain necessary. Pairing is scoped to one team and station. One browser profile carries one station credential at a time; do not use one profile as several physical station laptops.

## During the circuit

The server checks the pairing and candidate-session binding before returning current station content or accepting answers. Team start also requires all six signed-in candidates to be bound to the correct starting positions, with admission, sessions and pairings valid for the whole hour.

When the server advances a candidate, their old browser receives a hand-off view without the new question, choices or response. It cannot submit or replay an answer operation for the new station. The local recovery key and answer state are cleared from the page; encrypted records are retained under the existing recovery policy. The candidate signs out there, moves to the next paired station laptop and signs in again using their examination number and private code. The shared deadline continues; a new login does not restart a station or add time. Other candidates use the same station browser in their turn.

Candidate sign-out clears the candidate session, not the station pairing. Re-login at another station replaces the candidate's previous session; a delayed sign-out using the old token cannot revoke the newer session. Unsynced answers from the previous station are not transferred or accepted after cutoff.

## Pairing lifecycle and safeguards

- Pairing codes and browser tokens have 256 bits of randomness. Only hashes are stored in PostgreSQL. Codes are shown once to the administrator and consumed atomically; browser tokens are delivered only in an HttpOnly, SameSite=Strict cookie scoped to /api/candidate. Production requires trusted LAN HTTPS and COOKIE_SECURE=true.
- Claimed browser credentials expire after twelve hours. Candidate sessions record both pairing identity and version. Reissuing or revoking a pairing before the run invalidates its previous token; candidates must sign in again after re-pairing.
- Administrative issuance/revocation requires a valid staff session, permission, same-origin request, current device version and reason. Device identity cannot change or be deleted; all lifecycle actions are audited transactionally. Candidate responses expose only public pairing status and station numbers, never device hashes or credentials.
- Ordinary issuance/revocation is locked after a team starts. The separate supervised replacement operation requires a reason and explicit confirmation, revokes the old station credential and bound candidate sessions, and issues a one-use backup code within the original team hour. It never pauses or resets a deadline. See STATION_OPERATIONS.md.

## API and migration

Migration 016 adds station_devices, candidate-session device/version bindings and team_plans.require_station_pairing. Existing team rows are false; new plans default true. Team plan writes accept requireStationPairing, while omitted updates preserve the previous setting.

Administrator endpoints under /api/examinations/:examId/team-plans/:planId:

- GET station-devices: public device metadata and versions, without credential hashes.
- POST station-devices/:position/issue: version, label and reason; returns the one-use code and expiry. A lost response requires refresh and issuance of a replacement code rather than guessing the previous code.
- POST station-devices/:position/replace: current version, label, reason (10–500 characters), confirmed:true; ongoing team only. Claim expiry is capped at the original team end.
- POST station-devices/:position/revoke: version and reason; before team start only.

Candidate endpoints:

- POST /api/candidate/station-device/claim: code; sets the station cookie and returns public station information.
- GET /api/candidate/station-device: current public pairing status.
- Candidate attempt views include stationAccess.required, allowed, targetPosition and devicePosition. A denied view has currentStation:null and response:"". This preserves movement/timer status without exposing a question on the wrong station browser.

## Remaining boundaries

This does not attest physical hardware, prevent a privileged user copying a browser profile, enforce OS kiosk mode, bind examiner checklist access to station occupancy, automate identity-free hand-off, load questions while offline or recover unsynced answers from a failed laptop. Candidate movement still requires invigilator oversight and re-entry of the private code. Wired-LAN hardware acceptance, full security/device testing and complete offline operation remain pending. Logical preview mode deliberately has no station enforcement. Production readiness is not claimed.
