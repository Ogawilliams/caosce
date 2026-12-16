# Candidate and Procedure examiner assignments — 0.24

## Add candidates to an examination

1. Open **Assignments** and choose a **draft** examination.
2. Check the displayed programme and academic session. Only active candidates matching both are eligible. Existing roster members are excluded from the search results.
3. Search by name, matriculation number or level. Tick the candidates you want, or choose **Select this page**. Selections are retained across searches and result pages within the chosen examination.
4. Enter an examination number for each selected candidate and select **Add selected candidates**. Up to 500 can be added in a batch. All numbers and capacity are checked before saving; if any check fails, nobody in that batch is assigned.
5. Check the roster and candidate count. If the response is lost, **Retry adding selected candidates** sends the original request using its durable receipt identity, rather than creating duplicate assignments. Keep the page open while resolving an uncertain save.

**Add one candidate instead** retains the existing single-candidate form. **Import assignments from CSV (optional)** retains the file-import workflow without obscuring manual selection. Changing examinations starts a separate selection. Unsaved selections are page-local, not an offline enrolment queue.

If the list is empty, clear the search and check the candidate's active status, programme and academic session in Candidates. A candidate already assigned does not need adding again. Non-draft examinations explicitly display that assignments are locked; this protects a running examination's frozen roster.

The selector uses the existing preview/commit enrolment service. Its database transactions, reserved-number checks, permission/origin checks, capacity locking, audit writes and exact-retry receipts remain authoritative. No new database migration or weaker eligibility rule was introduced.

## Assign examiners to a Procedure station

1. Register an active examiner in **Examiners**.
2. Open **Stations**, choose the draft examination and select **Station configuration**.
3. In **1. Add examiners to this examination**, choose a registered examiner and select **Add examiner to examination**. This prerequisite can also be completed in Assignments.
4. In the Procedure station card below, choose **Examiner for [station code]**, then **Allocate examiner to [station code]**.
5. The examiner appears in that station's examiner pool and sees it after signing in. Repeat for additional examiners or Procedure stations as needed.

Station creation, checklist configuration and examiner assignment remain separate. A Procedure station can be created and allocated before its checklist is complete, but marking cannot open until the complete six-station readiness checks pass. A station supports up to 25 allocated examiners; one candidate still receives only one final grading at that station. Question stations never accept examiner allocation.

Inactive examiners, unassigned examiners, duplicate allocations and non-draft changes remain rejected by the API. Removing an examiner's examination assignment also removes their active station allocations under the existing audited workflow.

## Verification scope

The dedicated browser/PostgreSQL workflow checks selection across searches, all-or-nothing duplicate-number rejection, lost-response retry, persisted rosters after refresh, single-candidate assignment, academic-session exclusion, two examiners at one Procedure station, absent Question-station examiner controls, examiner sign-in visibility and 390px layout checks. Existing registration, capacity, assignment-removal, inactive-account and station-authorization tests remain in the regression suite.
