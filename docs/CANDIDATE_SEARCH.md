# Candidate search and paging - release 0.16

The Candidates screen now searches PostgreSQL across the full register instead of filtering only the first 1,000 records. It shows 50 candidates per page, matching totals and visible row ranges. Previous/Next controls navigate the filtered list. Search matches literal, case-insensitive text in the full name, matriculation number or level. Programme, active/inactive status and academic-session filters can be combined. A complete session such as 2026/2027 is required; clear it for all sessions.

Examination assignments have a separate **Find candidate to assign** search and Previous/Next eligible-page controls. The server returns only active candidates matching that examination programme/session and excludes already-active enrolments. An inactive enrolment can be reactivated through the existing assignment action. Selection is reset when search, examination or page changes. Existing assignment capacity, duplicate examination-number and draft-only checks remain authoritative at write time.

## API

GET /api/candidates/page accepts strict optional query parameters:

- search: trimmed literal text, maximum 100 characters
- programme: NURSING or MIDWIFERY
- status: ALL (default), ACTIVE or INACTIVE
- academicSession: consecutive years YYYY/YYYY
- eligibleFor: examination UUID, validated to exist
- offset: whole number 0 through 10,000,000, default 0
- limit: whole number 1 through 100, default 50

The response is `{items,total,offset,limit}`. Each item contains the existing candidate ID, name, matriculation, programme, level, session, active flag and version. Count and page are read in one repeatable-read transaction, ordered by full name then ID for deterministic ties. Queries are parameterized; percent/underscore and SQL-looking text are literal search terms. Unknown parameters, invalid filter values and out-of-range page sizes are rejected. An active administrative staff session is required. Exam eligibility narrows any other supplied filters.

Legacy GET /api/candidates still returns an array capped at 1,000 for existing clients. The staff candidate and assignment screens no longer depend on it. Examiner browsing and examination roster displays retain their existing behavior.

## Browser behavior and limits

Search is delayed briefly to avoid a request for every keystroke. Superseded responses are ignored, old candidate options are cleared while loading, and paging controls/assignment selection are disabled while searching. Candidate create/edit/import refreshes the current page. If a refresh removes the last row from a nonempty final page, the view returns to the new final page. Filters reset their offset.

Offset pages reflect the live register. Concurrent additions or edits can move records between pages; this is an operational browser, not an immutable export. Count/page consistency within one request is guaranteed by the database snapshot, not across separate page requests. Large-scale indexing and load certification remain pending. Release 0.17 adds [bulk examination assignments](ENROLMENT_IMPORT.md). Formal attendance, photos and examiner import remain pending.
