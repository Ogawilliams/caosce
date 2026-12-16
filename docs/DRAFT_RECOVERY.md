# Manual encrypted draft recovery — release 0.5

An examiner can explicitly download an encrypted recovery file from a loaded marking form, including during a network outage. Downloads contain one assessment's unsent scores/comments, owner/server/station/candidate identifiers, checklist/base assessment versions, timestamp and, when present, the exact uncertain request (including operation UUID and submit intent). No names, usernames, passwords or session credentials are included. Identifiers and entries are inside the ciphertext; the random filename contains no candidate identifier. Recovery files are not official assessment records.

## Encryption and storage

Browser Web Crypto provides AES-256-GCM with a fresh random 96-bit IV and 128-bit authentication tag. Every export generates a fresh random 128-bit salt. PBKDF2-HMAC-SHA256 derives a non-extractable encryption key with 600,000 iterations from a separate 12–200-character recovery password. A fixed authenticated context binds the format and algorithm suite. Parameters are fixed by the format version, never accepted from a file as attacker-selected work factors. The envelope strictly permits only format, salt, IV and ciphertext. Imports are limited to 128 KiB before parsing/decryption; decrypted payloads have strict bounded schemas. All errors leave the existing form intact.

The implementation uses the [W3C Web Cryptography API](https://www.w3.org/TR/webcrypto/). Review and institutional security acceptance remain required. Password quality still matters. Browser scripts running in the application origin can access entered plaintext/passwords; file encryption is not protection against a compromised browser or application. HTTPS or localhost and a compatible browser are required.

Passwords stay in component memory while entered and are cleared after each attempt; they are not persisted or transmitted. JavaScript cannot guarantee zeroization of all memory copies. The application does not write plaintext or keys to browser storage. Downloaded files remain under browser/operating-system management until deleted; the app cannot reliably attest download completion, revoke old files or enforce retention. A success message says the download was requested and asks the examiner to verify it. There is no password reset. Institutional device and retention policy must cover downloaded files before real use.

## Restore and synchronization

1. Sign in online as the original examiner and load the same station/candidate.
2. Select the file, enter its password and explicitly confirm replacement of form entries.
3. Fetch fresh assessment context using the authenticated API. Check server origin, examiner ID, station, candidate and checklist revision. Validate recovered scores against the current criterion IDs and maximums and enforce the comment policy.
4. For an ordinary unsent draft, require identical base assessment version and current edit permission. A stale/locked assessment is refused without replacing the form. There is no automatic merge or force overwrite.
5. For a saved uncertain request, restore its exact body, method/submit intent and operation UUID, then require the examiner to explicitly retry. A changed server version or closed marking may mean the operation already committed; existing server authorization/receipts decide replay versus conflict. An uncommitted stale request cannot bypass the server's version, assignment, session, lifecycle or submission checks.
6. Restoration itself sends no marks. Normal save/submit/retry is still required, with transactional audit and immutable submissions. Delete obsolete recovery files after confirming the server outcome, following institutional policy.

No new API, database migration, server export endpoint, automatic upload, autosave, service worker, full offline page loading, background sync or device enrollment is introduced. A file downloaded before further edits does not contain those later edits. Unsaved-navigation warnings remain even after a download. Offline work on another candidate requires loading that candidate online first. Cross-browser portability beyond the tested Chrome workflow remains unverified.

The deployment/device/navigation policies and candidate concurrency remain configurable as before. This feature deliberately does not choose a permanent managed-device policy or expand candidate delivery capacity. Full local-first offline operation remains on the readiness checklist.

## Verification scope

Automated crypto tests exercise randomized encryption, successful round trips, wrong passwords, ciphertext tampering, unknown formats, size/schema limits, owner/context mismatches, stale/locked records, invalid scores/comments and exact pending receipt preservation. The browser workflow exports with its connection disabled, reloads online, rejects an incorrect password, restores unsent entries, then exports/restores a committed request whose response was deliberately lost and verifies retry keeps saved revision 1. See VERIFICATION.md for actual run outcomes.

## Release 0.6 update

[Automatic encrypted device drafts](AUTOMATIC_DRAFTS.md) now provide opt-in IndexedDB saving and foreground draft sync in addition to the recovery-file flow described above. File downloads remain manual, separately encrypted and separately retained. Whole-application offline loading and a background sync service remain unimplemented.
