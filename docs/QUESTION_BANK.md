# Reusable Question bank - release 0.14

Administrators can create four-choice, single-correct-answer MCQs for Nursing or Midwifery, search by code/title/prompt/competency, filter programme/status, edit, archive/reactivate and inspect revision history. Lists are paginated at 50, with an API maximum of 100. There is one MCQ per Question station in this release. Procedure stations continue to use examiner checklists.

Each bank question has a unique uppercase code, title, programme, competency, prompt, four distinct choices A-D, correct choice and positive whole-number marks. Codes remain reserved while archived. Changes require the current version and append a database-protected immutable revision and audit event in the same transaction. Audit summaries omit prompt, choices and keys; staff-only revision records deliberately retain them. Concurrent stale edits receive HTTP 409.

In **Stations**, choose a draft examination, find an active bank question for that programme, then enter the copied station code/name, sequence, seconds and result weight. The server checks the current bank version and copies the prompt, competency, choices, key and maximum marks. Client-supplied answer keys are rejected by the copy endpoint. The station references the exact immutable bank revision. Later bank edits or archival do not alter that station or any candidate delivery snapshot.

Station metadata changes retain the source reference. Editing its prompt, choices, key or marks detaches the current copy from its bank reference; prior station revisions retain the original reference. Updating an examination to the newest bank version is deliberately manual. Answer keys never enter candidate-facing bank routes: bank endpoints require an active administrative session. Existing candidate delivery continues to hide frozen correct answers.

## API

- GET /api/question-bank?search=&programme=NURSING&status=ACTIVE&offset=0&limit=50
- POST /api/question-bank: code, title, programmeCode, competency, prompt, mcq
- PATCH /api/question-bank/:id: same full document plus version and active
- GET /api/question-bank/:id/revisions
- POST /api/examinations/:id/stations/from-question-bank: questionId, questionVersion, code, name, position, durationSeconds, resultWeight

All writes require the trusted Origin and administrator session. Migration 011 adds the bank/revision tables and optional station provenance pair, preserving existing stations and marks.

## Limits

Bulk import/export, multi-question stations, random selection, media, richer question formats, approval workflows and cross-institution sharing remain pending. Bank form drafts are not saved offline. The bank form warns before leaving unsaved changes. Searching returns the first matching page; narrow the station-copy search to find additional questions. Institutional acceptance, backup recovery, deployment security, device coverage and load certification remain outstanding.
