# Registration and assignments — release 0.2

Migration 002 adds candidates, candidate_enrolments and examiner_assignments. Historical migration 001 is unchanged. Existing examination drafts and users are preserved.

Identity/session authorization now lives in an exported IdentityModule. The new PeopleModule owns its controller and validation schemas. Both super administrators and examination administrators receive `people:manage`, centrally across both programmes. Examiner accounts can only be created as EXAMINER; API input cannot set another role. Candidate profiles are not login accounts.

## New endpoints

All are under `/api`. Session and same-origin mutation requirements continue to apply.

| Method/path | Permission | Behavior |
|---|---|---|
| GET /candidates | people:manage | Up to 1000 candidate records |
| POST /candidates | people:manage | Register a unique, normalized matriculation number |
| PATCH /candidates/:id | people:manage | Full editable profile plus active boolean and expected version |
| GET /examiners | people:manage | Up to 1000 examiner identities, excluding credentials |
| POST /examiners | people:manage | Create fixed EXAMINER role with salted password hash |
| PATCH /examiners/:id | people:manage | `{active:boolean}`; disabling revokes sessions |
| GET /examinations/:id/people | people:manage | Candidate/examiner roster |
| POST /examinations/:id/candidates | people:manage | `{candidateId,examinationNumber}` |
| POST /examinations/:id/examiners | people:manage | `{examinerId}` |
| DELETE /examinations/:id/candidates/:personId | people:manage | Soft-remove draft assignment |
| DELETE /examinations/:id/examiners/:personId | people:manage | Soft-remove draft assignment |
| GET /examiner/examinations | EXAMINER only | Own assigned examination metadata; no roster/checklists |

Candidate input: `{fullName,matricNumber,programmeCode,level,academicSession}`. Programme is NURSING or MIDWIFERY; session is a consecutive year pair such as 2026/2027. Editing adds `{version,active}`. Examiner creation accepts `{displayName,username,password}`; minimum password length is 14. Identifiers are normalized; unknown input fields and malformed UUIDs are rejected. Duplicate identifiers/assignments, stale candidate edits, mismatched programmes/sessions, inactive records, non-draft assignment writes and full rosters return 409. Missing records return 404. Authentication and permissions return 401/403.

## Integrity and concurrency

Every registration/edit/assignment mutation and audit insertion share one database transaction. Passwords and password hashes are excluded from audit payloads and API responses. Examiner account updates target EXAMINER roles only, so they cannot disable an administrator through these endpoints. Login now locks the user row while verifying credentials and creating the session, serializing against disabling/reactivating the account.

Assignment transactions lock the examination before checking status, duplicates, candidate/examiner validity and capacity. Concurrent requests for the last place serialize. Capacity is now enforced as a registration limit; this does not measure or enforce simultaneous exam delivery capacity. Candidates are also locked when their profile is edited/assigned. Examination numbers are unique and reserved within the examination even after soft removal. Reassignment of the same candidate reuses the historical relationship; audit events retain each change. Disabled candidates continue to count towards the roster until unassigned.

Profile edits are version checked and blocked where active assignments have conflicting programme/session or any non-draft status. Future activation must freeze candidate details and introduce historical corrections/promotion workflows before real multi-session examinations. No existing assessment records can be deleted because assessment functionality does not yet exist.

## Remaining work

Candidate verification/login, photographs, imports, account recovery and forced first-login password change, examiner name/username editing, granular programme permissions, pagination beyond register limits, and station assignments remain pending. Examiner assignment is examination-wide and does not grant access to candidates or score entry. Single/dual marking is still configuration only. No new claims about offline or production readiness are made.

Runtime database roles additionally need SELECT/INSERT/UPDATE on candidates, candidate_enrolments and examiner_assignments, and INSERT/UPDATE on EXAMINER users (prefer stored procedures or column grants for deployment). Least-privilege deployment remains an unmet readiness gate.
