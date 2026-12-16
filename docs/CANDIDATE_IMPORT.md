# Bulk candidate registration - release 0.15

Administrators can download a blank CSV template, fill it in, upload a UTF-8 CSV and preview all rows before registration. The five required headers are `fullName,matricNumber,programmeCode,level,academicSession`; header order and case are flexible. Programme values are NURSING or MIDWIFERY, and academic sessions use consecutive years such as 2026/2027. Matriculation numbers are normalized to uppercase using the existing candidate schema.

The parser supports UTF-8 BOM, CRLF/LF/CR, quoted commas, escaped double quotes and quoted newlines. Blank records are ignored. Error row numbers are logical CSV record numbers after the header, not physical text lines when fields span lines. Files are bounded to 120,000 characters on the API, 120,000 bytes in the browser, and 500 candidates per batch. The import routes alone accept JSON up to 256 KB; other routes retain their 32 KB limit.

Preview writes no candidate records. It validates all fields, duplicate matriculation numbers within the file and existing candidates, including inactive records. Every row must pass; no invalid rows are silently skipped. Registration does not automatically enrol candidates in an examination. Existing matriculation numbers are never updated by import.

## Commit and retries

The preview returns a SHA-256 of the exact CSV. Commit requires that same text/hash and a new operation UUID. It revalidates everything against the current database and uses a single transaction for all candidate inserts, individual CANDIDATE_CREATED audit events, a CANDIDATES_IMPORTED summary and a durable import receipt. Audit failure or a racing uniqueness conflict rolls the entire batch back.

The operation UUID is serialized using a PostgreSQL transaction advisory lock. Repeating the same request by the same active administrator returns the stored receipt without new candidates or audit records. Reusing a UUID for another actor or CSV is rejected. Receipts are append-only in migration 012 and contain the count/candidate IDs rather than uploaded CSV. Import summaries include a count/hash without names or raw file content; individual candidate audit events retain the existing matriculation/programme convention.

The browser retains the request UUID after an ambiguous network failure and offers **Retry candidate import**. Keep the page open and retry to obtain the original receipt. This retry state is not persisted across refresh or navigation. After leaving the page, inspect the candidate register before starting a new import; uniqueness checks still prevent duplicate matriculation records. Files and previews remain in memory only and are not uploaded to a file store.

## Routes

- POST /api/candidates/import/preview: `{ csv }`
- POST /api/candidates/import/commit: `{ csv, previewHash, operationId }`

Both require an active administrator session and trusted Origin. Account status/session/role are rechecked inside the transaction. Examiner/candidate access is denied. Unknown body fields are rejected. Invalid CSV structure is HTTP 400; row errors appear in preview, and block commit. A changed payload or racing identifier returns HTTP 409; invalid rows found at commit return HTTP 400.

## Limits

CSV import supports candidate registration only. Release 0.17 adds [examination assignment import](ENROLMENT_IMPORT.md). Examiner imports, photo import, XLSX input, updating existing candidates and asynchronous very large jobs are pending. Release 0.16 adds [full-register candidate search and paging](CANDIDATE_SEARCH.md); the legacy array endpoint remains capped for older clients. No deployment, backup-restoration, security or full-load acceptance is claimed.
