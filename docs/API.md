Release 0.22 adds [station browser pairing endpoints](STATION_PAIRING.md), candidate session bindings and stationAccess metadata.

Release 0.21 adds public station-number/type movement metadata to candidate attempt views; no future prompts or answer keys are included. See [movement guidance](STATION_MOVEMENT.md).

Release 0.20 adds the administrator-only [coordinated team start endpoint](TEAM_STARTS.md), with immutable retry receipts.

Release 0.19 adds [team planning endpoints](TEAM_PLANS.md), restricted to exam administrators; execution remains disabled.

# First-slice API

Release 0.4 adds protected examiner draft/submission and marking-control endpoints; see [ASSESSMENTS.md](ASSESSMENTS.md). Candidate examination delivery remains unavailable.

Release 0.2 adds registration and assignment endpoints; see [REGISTRATION.md](REGISTRATION.md). The endpoints below remain available.

Release 0.3 adds stations, immutable checklist revisions, examiner allocations and unofficial score previews; see [STATIONS.md](STATIONS.md).

All paths are same-origin through the Next.js `/api` proxy. JSON bodies are limited to 32 KiB. Responses are never cacheable. Non-GET requests require an Origin header equal to APP_ORIGIN. Credentials use the HttpOnly session cookie; no bearer token or browser localStorage credential is used.

| Method/path | Authorization | Behavior |
|---|---|---|
| GET /api/health | Public | Database liveness; returns 503/500 on failure |
| POST /api/auth/login | Public, origin checked | `{username,password}`; issues staff session cookie |
| GET /api/auth/me | Active session | Current identity/role; no password/session hash |
| POST /api/auth/logout | Active session, origin checked | Revokes current session and clears cookie |
| GET /api/programmes | exam:read | Nursing/Midwifery programme lookup |
| GET /api/examinations | exam:read | Most recent 200 configurations |
| POST /api/examinations | exam:create, origin checked | Creates DRAFT and audit event atomically |
| GET /api/audit | audit:read | Most recent 200 audit entries |

Create body:

```json
{
  "title": "Midwifery clinical competency examination",
  "programmeCode": "MIDWIFERY",
  "academicSession": "2026/2027",
  "markingMode": "DUAL",
  "candidateCapacity": 100,
  "devicePolicy": "MANAGED_ONLY",
  "navigationPolicy": "SEQUENTIAL"
}
```

The final three fields have the shown defaults if omitted. All other fields are required; unknown fields are rejected. The server determines ID, creator, status, version and timestamp. 400 means invalid input; 401 means failed authentication/session; 403 means missing permissions or untrusted origin. Creation returns 201 only after the database transaction commits. Neither activation nor marking/scoring is implemented. Listings currently have a hard limit of 200; pagination/search are a required follow-up before larger school datasets.

Release 0.5 encrypted draft recovery is client-side only, with no new endpoints. Restore reads current context and normal save/retry uses the existing authenticated assessment endpoints; it cannot bypass their permissions, lifecycle or revision checks. See [DRAFT_RECOVERY.md](DRAFT_RECOVERY.md).

Release 0.6 adds client-side encrypted device autosave and foreground draft sync; see [AUTOMATIC_DRAFTS.md](AUTOMATIC_DRAFTS.md) for key lifecycle, version/conflict behavior, storage failures, password/retention limits and operating steps. There are no new endpoints or PostgreSQL migrations. Existing server authorization and immutable-submission rules still apply.

Release 0.7 adds [candidate admission and station delivery endpoints](CANDIDATE_DELIVERY.md#api), separate candidate authentication, server deadlines and individual controls. The marking response now reports candidateDeliveryAvailable=true for this implemented station-delivery slice; full question-bank delivery and grading remain pending.

## Release 0.8 station types

Station create/update accepts `stationType: "QUESTION"` for a candidate written-answer station: nonblank `candidateInstructions` holds the question prompt, `criteria: []`, `weight: 0`. No checklist examiner allocation or checklist score preview is permitted. Procedure stations retain the compatible `ASSESSED` API/storage value. Legacy `REST` remains supported for saved scheduling breaks. UI creation offers Procedure and Question only.

New candidate snapshots return `responseMode: "TEXT"` for Question and `"NONE"` for Procedure. Procedure SAVE and nonempty FINISH responses return 400; an empty FINISH ends the candidate period independently of examiner checklist submission. Historical snapshots without responseMode retain their existing behavior. Question save/finish uses the existing bounded `response` field and idempotent operation identifier. See [STATION_TYPES.md](STATION_TYPES.md).

## Release 0.9 Question reviews

See [QUESTION_REVIEWS.md](QUESTION_REVIEWS.md) for the two administrative review endpoints, strict request format, provisional score limitations, immutable revision history and eligibility/authorization rules. Procedure checklist endpoints remain unchanged.

## Release 0.10 automatic Question scoring

See [AUTOMATIC_QUESTIONS.md](AUTOMATIC_QUESTIONS.md) for station mcq configuration, frozen-key secrecy, selected-option response format, finish/timeout scoring, immutable results and retained legacy API compatibility.

## Release 0.11 working results

GET `/api/examinations/:id/results-overview` returns a consistent administrative snapshot of Question totals, separate submitted Procedure percentages, missing counts and completeness flags. It is read-only and explicitly unofficial. See [RESULTS_OVERVIEW.md](RESULTS_OVERVIEW.md) for permission, privacy and calculation rules.

## Release 0.12 working reports

POST `/api/examinations/:id/results-report` with `{format:"SUMMARY"}` or `{format:"STATIONS"}` downloads an audited CSV attachment for administrative sessions. Snapshot/audit writes commit together before the response is served. See [RESULT_REPORTS.md](RESULT_REPORTS.md) for fields, privacy, spreadsheet handling and hash headers.

## Release 0.13 result sheets and examiner pools

See [RESULT_SHEETS.md](RESULT_SHEETS.md) for weighted statistics, versioned result-sheet branding settings, the audited PDF endpoint and the one-final-grading station/candidate rule. Earlier dual-examiner submission expectations no longer apply.

## Release 0.14: Question bank

See [Question bank](QUESTION_BANK.md) for administrative routes, immutable revisions, optimistic updates, audit transactions and station-copy provenance. Bank changes do not propagate into examination copies.

## Release 0.15: candidate CSV import

See [candidate import](CANDIDATE_IMPORT.md) for administrator-only preview/commit routes, request bounds, errors and retry receipts.

## Release 0.16: candidate search

GET /api/candidates/page provides bounded, filtered pages across the full register and optional examination eligibility. See [candidate search](CANDIDATE_SEARCH.md) for parameters and consistency rules. The legacy array route remains compatible.

## Release 0.17: bulk examination assignment

POST /api/examinations/:id/candidate-import/preview and /commit provide administrator-only whole-file assignment validation and atomic enrolment. See [assignment import](ENROLMENT_IMPORT.md) for payloads, concurrency and retry behavior.
