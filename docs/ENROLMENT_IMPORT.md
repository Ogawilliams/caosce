# Bulk examination assignments - release 0.17

In Assignments, select a draft examination, download the assignment template and upload a UTF-8 CSV with exactly `matricNumber,examinationNumber`. Headers are case-insensitive and may be reordered. Both identifiers are normalized to uppercase. Candidates must already be registered, active and match the examination programme and academic session. Registration and examination assignment remain separate operations.

The common CSV parser supports BOM, quoted fields, escaped quotes and embedded newlines, with 500 rows maximum and 120,000 characters API/120,000 bytes browser limits. Import routes have a dedicated 256 KB JSON body limit; ordinary routes keep 32 KB. Blank records are ignored, and row numbers identify logical CSV records including the header. No uploaded file is retained on disk.

Preview shows candidate names, matriculation numbers, examination numbers, reactivation status, row errors, current assigned count and configured capacity. Duplicate matriculation or examination numbers within the file are rejected. Already-active enrolments are errors, not silently skipped. Examination numbers reserved by another candidate, including inactive enrolments, are unavailable. An inactive enrolment for the same candidate can be explicitly reactivated by the import. It follows the existing individual-assignment rule for replacing that candidate's old number with a free new number.

Every row and the capacity check must pass. No candidates are created, deleted or removed by an assignment import. The commit rechecks eligibility and current assignments, locks the examination using the same lock as individual enrolment, and locks referenced candidate records in ID order. Thus concurrent individual and bulk enrolments share the capacity guard. Candidate changes between preview and commit can invalidate the batch.

## API and receipts

- POST /api/examinations/:id/candidate-import/preview: `{csv}`
- POST /api/examinations/:id/candidate-import/commit: `{csv,version,previewHash,operationId}`

Active administrative sessions and trusted Origin are required; status/session/role are rechecked inside the transaction. Preview is draft-only. The preview hash binds the exact CSV, examination ID and examination version. New commits require that version and a draft examination. All enrolments, individual CANDIDATE_ASSIGNED events, CANDIDATE_ASSIGNMENTS_IMPORTED summary and append-only durable receipt commit together. Any failure rolls the entire batch back. Migration 013 adds the receipt table and leaves existing enrolments and marks intact.

The same operation UUID/actor/examination/payload safely returns the existing receipt, including after the examination is subsequently opened. It does not mutate the current roster on replay. A UUID reused for a different request is rejected. New requests against non-draft examinations are rejected. The receipt contains assignment/reactivation counts, examination ID and import reference rather than raw CSV.

The browser retains the same operation UUID after an ambiguous connection failure and offers Retry assignment import. Keep the page open to retry. This state is not retained across navigation/refresh. After leaving the page, inspect the roster before re-uploading: existing enrolments are rejected rather than duplicated. Removing assignments remains an explicit separate action.

## Limits

The import is bounded and synchronous. Bulk examiner import, candidate photos, formal attendance, XLSX input and automated examination-number generation are not included. Preview is advisory; write-time validation is authoritative. Large workload, deployment security, backup restore and institutional acceptance remain pending.
