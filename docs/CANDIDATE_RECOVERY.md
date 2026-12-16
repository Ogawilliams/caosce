# Encrypted candidate device recovery - release 0.18.1

This extends the corrected six-station circuit; its ten-minute deadlines and no-back-navigation rules are unchanged. Each answer selection is encrypted and persisted locally. Before a SAVE is transmitted, its exact version, operation UUID and response are written to the encrypted device outbox. A confirmed server save clears the encrypted payload using the same compare-and-swap revision check, retaining a tombstone so stale tabs cannot resurrect it.

## Unlock and scope

After successful candidate login, the private access code unlocks the recovery store in memory. IndexedDB stores AES-256-GCM ciphertext, fresh random IVs, a random PBKDF2 salt, encrypted verifier, generation and revision. The code, raw key, answer and candidate/attempt identifiers are not stored in plaintext. The store key is a SHA-256 digest of a candidate-specific namespace, origin and attempt UUID. Keys derive through PBKDF2-SHA256 with 600,000 iterations and are non-exportable Web Crypto keys. The implementation follows the existing examiner recovery construction while retaining a distinct candidate namespace and authenticated data.

The key is not saved across a reload. A candidate with an existing browser session must enter the private access code again under Saved answer recovery; the server authenticates it before unlocking. No additional recovery password is introduced. Recovery and answer controls are blocked when encrypted storage cannot be prepared. HTTPS or localhost is required for Web Crypto; the wired centre deployment needs a trusted LAN HTTPS origin. Private browsing, quota exhaustion or disabled storage can block this preflight and must be resolved on the managed device.

## Recovery and conflicts

After unlocking, the browser fetches the current server attempt. It restores an unconfirmed local answer only for the same origin, attempt, station and exact deadline while that station is RUNNING with positive remaining time. An unsent draft also requires the same server version. An older pending request can be replayed only with its original operation UUID/body: the API decides whether it already committed or is now stale. A failed or lost response never causes a new UUID to replace an uncertain write automatically.

Expired/changed station copies are not restored or submitted. Reconnection never reopens the previous station, adds time or trusts a client timestamp to accept a late answer. Server deadline checks remain decisive. A same-station server conflict stops automatic syncing. Keep server answer is an explicit discard action for this tab's unconfirmed copy, with confirmation; it does not change server marks. A newer in-memory answer after a local-storage failure is retained rather than silently overwritten by an older device copy.

Local writes are serialized. Shared IndexedDB compare-and-swap generation/revision checks detect competing tabs and reject stale saves/clears. A failed save retains the previous durable record and shows an error; do not interpret that as a guarantee that an edit which never reached storage survives a crash. Logout locks the in-memory key; unconfirmed encrypted data is retained for private-code recovery. This is device-local recovery, not cross-laptop draft transfer.

## User workflow

1. Sign in with the examination number and private access code. Wait for encrypted device saving to be ready before Start.
2. Answer normally. The interface distinguishes encrypted device persistence from server confirmation; online autosave/retries run every two seconds.
3. After a reload, enter the private access code under Saved answer recovery. A still-valid draft/outbox can recover and sync automatically.
4. If the station has expired, continue at the server's current station. Its earlier local answer cannot be resubmitted.
5. If a conflict/storage error appears, keep the page open and involve the invigilator. Keep server answer explicitly discards this tab's conflicting answer.

## Remaining boundaries

- A browser crash can lose edits not yet committed to IndexedDB; the interface reports persistence failures rather than claiming zero-loss guarantees.
- If the entire station expires while disconnected, unreceived answers are not accepted late. Tamper-resistant offline submission time attestation is not implemented.
- Loading the app while offline and delivering new Question content without the server remain pending. The current timer still locks locally during an interruption.
- Candidate device recovery is not a substitute for OS kiosk enforcement, device compromise/XSS protection, physical team/station hand-off, wired-LAN load tests, backup recovery or institutional acceptance.
- Access-code rotation and device reuse need an institutional lifecycle policy; old encrypted copies remain protected by the code that originally created them. No retention certification or automatic deletion schedule is claimed.

No database migration or changes to scoring were required. This feature does not claim complete offline examination operation or production readiness.
