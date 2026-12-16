> Station setup was reorganized in 0.25: [create the examination, create station basics, then configure marking](STATION_SETUP_WORKFLOW.md). New examination creation opens Stations automatically.
>
> For the current, shorter workflow, use [START_HERE.md](START_HERE.md). This longer guide includes historical release instructions; the fixed six-station protocol and examiner-pool rule take precedence.

> **Core rule correction, release 0.18:** examinations use exactly six stations: Procedure 1/3/5 and Question 2/4/6, ten minutes per station and sixty minutes overall. Old instructions below for early Finish, timer pause or extension are historical and no longer apply. Candidate stations advance automatically. See [the current protocol and operational blockers](CIRCUIT_PROTOCOL.md).

# Using the CAOSCE setup screens

Open CAOSCE and sign in with the account provided by your administrator. The local preview uses a separate database from school records. Candidate access is available after staff admission; use fictional data in this development release.

## 1. Create the examination

Choose **Examinations**. Enter its title, programme and academic session. Set the number of candidates you plan to register. Procedure stations use examiner pools with one final grading per candidate/station. Save the examination draft.

## 2. Register candidates

Choose **Candidates**. Enter each candidate's name, matriculation number, programme, class/level and academic session. Select **Register candidate**. The candidate appears in the register after saving.

Search by name, matriculation number or level, or filter by programme. Choose **Edit [name]** to correct a record. Clearing **Active candidate** disables future assignments. If another administrator has changed the same record, reload it before trying again. Remove conflicting draft assignments before changing a candidate's programme or session. Records attached to a non-draft examination are protected from editing in this screen.

## 3. Register examiners

Choose **Examiners**. Enter the examiner's name, a unique username and an initial password of at least 14 characters. Share those credentials privately. Never use a real institutional password in the local preview.

**Disable account** signs the examiner out and blocks further sign-in. You will be asked to confirm. **Reactivate account** allows sign-in again, but revoked sessions remain invalid. Password resets and profile-name editing will be added later.

## 4. Assign people

Choose **Assignments** and select a draft examination. Search and tick matching candidates, enter an examination number for each, then select **Add selected candidates**. To add just one, expand **Add one candidate instead** and use **Assign candidate**. Only active candidates from the same programme and academic session are offered. Examination numbers are unique within that examination. The candidate count cannot exceed the configured capacity, even if two administrators assign simultaneously.

Select an active examiner and choose **Assign examiner**. This assigns the examiner to the whole examination. Alternatively, use **Stations → Station configuration → Add examiner to examination**. Then choose the examiner in the Procedure station card and select **Allocate examiner to [station code]**. Question stations have no examiner allocation. See [ASSIGNMENT_WORKFLOWS.md](ASSIGNMENT_WORKFLOWS.md).

You can remove assignments from a draft after confirming. Assignment rows are retained as inactive records and each change is audited. Removing an assignment does not delete the candidate or examiner. An examination number previously used by a different candidate remains reserved.

## 5. Examiner view

When an examiner signs in, they see their assigned examinations and allocated stations, including instructions and assessment checklists. They cannot open administrative registers or another examiner's scores. After an administrator opens marking, they can save and submit their own assessments as described below.

## 6. Set up stations and checklists

Choose **Stations** and select an examination draft. Enter a unique station code, name, sequence number and duration in seconds. Add candidate instructions, examiner instructions and the competencies assessed.

An **assessed station** needs a checklist. For each criterion, enter its description, scoring type and weight. Binary criteria score zero or one. Rating criteria score whole numbers up to the maximum you choose. Larger relative weights contribute more to that station's percentage. A critical-fail criterion flags failure when its score is at or below the threshold you enter; zero is the default.

A **rest station** has no checklist, scoring weight or examiner allocation. Save the station and checklist when finished. **Edit [code]** updates the draft and saves a new revision. **History [code]** displays previous checklists. **Archive [code]** removes a station from the active sequence and revokes its examiner allocations while keeping its history.

Within each assessed station, select an examiner already assigned to the examination and choose **Allocate examiner**. Single marking permits one examiner per station; dual marking permits two. If an examiner is disabled, remove their allocation before replacing them.

**Preview scoring [code]** lets you enter illustrative scores and check the percentage and critical-fail flags. These are examples only; no candidate score is saved. The **Configuration check** lists missing candidates, stations or examiner allocations. Passing that check does not activate the examination.

## What comes next

Bulk imports, photographs, question-bank delivery, circuit timing, full offline application loading, candidate offline recovery, assessment corrections, moderation, overall grading and reports remain outstanding. This release must not be used to conduct a real examination yet.

## 7. Open examiner marking

As administrator, choose **Marking**, select the examination, enter a reason and choose **Open examiner marking**. Opening requires candidates, valid checklists, both sets of station instructions and the required examiner allocations. Setup is locked once marking opens. Choose whether examiner comments are allowed before opening; that choice is then fixed.

Opening enables staff marking and freezes setup. It does not start candidate timers; admit candidates separately in Delivery. **Pause marking** prevents new saves/submissions; **Resume marking** allows them again. **Refresh marking status** retrieves current completion counts.

## 8. Save and submit an assessment

Sign in with an examiner account. In **Examiner marking**, choose an allocated station and an assigned candidate. Enter checklist scores and comments where permitted. **Save assessment draft** saves incomplete work to the server. Wait for the saved confirmation before leaving. To recover a saved draft after refreshing, select the same station and candidate again.

Score every criterion before choosing **Submit assessment**. Confirm only after checking the candidate and scores: submitted records are read-only in this release. The displayed station calculation is an unpublished assessment, not the candidate's final examination result. Each examiner sees only their own work.

If a save is not confirmed, keep the tab open and use **Retry last assessment request** when the connection returns. Retrying the same request cannot duplicate the saved assessment. **Reload saved assessment** retrieves the server's copy; confirm only if you are prepared to discard unsaved entries. For a protected copy before leaving the tab, use encrypted recovery below. For automatic device saving, see step 11 below.

## 9. Close marking

As administrator, refresh the marking counts. **Close marking** becomes available when every expected assessment has been submitted. Enter a reason and confirm. Closed marking cannot reopen through the interface yet. Closing does not approve, publish, average dual marks or generate final results.

## 10. Keep a protected copy during a Wi-Fi problem

With the candidate's marking screen still open, find **Protect a draft during a connection problem** below the checklist. Enter a separate recovery password of at least 12 characters, then choose **Download encrypted draft**. Check your browser's downloads to confirm the file was saved. This works without Wi-Fi once the screen has loaded. Make another copy after further edits; copies do not update automatically.

Keep the file and password safe. CAOSCE cannot reset this password. The file does not count as a server save or a submitted assessment. You will still see an unsaved warning when leaving the page.

When connected again, sign in using the same examiner account and select the same station and candidate. Choose the saved file under **Encrypted recovery file**, enter its recovery password, and choose **Restore encrypted draft**. Confirm, review the restored entries, then choose **Save assessment draft**. If the copy contained a request whose response was lost, choose **Retry last assessment request** instead; CAOSCE preserves that request so it cannot create a duplicate save.

Recovery checks the current server record first. An older unsent draft cannot overwrite a changed or locked assessment. Ask the administrator for help if a conflict appears; keep the file until resolved. Wrong passwords and damaged files leave the current form unchanged. Delete obsolete downloaded files after you have confirmed the server save and according to your institution's retention policy.

The whole application cannot yet reopen without a network connection. This release provides manual encrypted recovery files from a loaded screen, with online validation on restore.

## 11. Save drafts automatically on this device

In the selected candidate assessment, find **Automatic draft saving on this device**. Enter a separate device password of at least 12 characters and choose **Enable automatic draft saving**. This enables encrypted storage for this assessment in this browser. Keep the password safe: you will need it after a refresh or sign-out, and CAOSCE cannot reset it.

Work normally. After a short pause in editing, the status says **Saved securely on this device**. During Wi-Fi trouble, wait for this message before leaving. **Draft saved to the server** and the saved revision mean the server has confirmed your work. Device saving alone does not submit marks. Entries typed immediately before closing may not yet be saved.

**Sync drafts automatically when connected** starts selected. While this screen remains open and unlocked, drafts save to the server when connected and retry on reconnect. You can turn syncing off and still save securely on the device. A server problem that does not cause a browser reconnect event may need **Retry last assessment request**. Submitted assessments and uncertain submission requests always need your explicit action.

After a refresh, sign in online, select the same station and candidate, enter the device password and choose **Unlock device draft**. Inspect **Review entries saved on this device**, then choose **Restore device draft for review**. The server is checked before any form entries change. Automatic syncing is switched off after restore so you can review first. Save manually, retry the original request, or re-enable draft syncing when satisfied.

If the server record has changed or another tab has updated the device copy, CAOSCE stops rather than overwriting it. Keep the copy, inspect its entries and review the current server record. Lock and unlock again to read the latest device copy after a tab conflict. Close duplicate marking tabs. **Delete device copy** requires confirmation and permanently removes that copy and its password setup from this browser; use it only after you no longer need the unsent entries. Server records do not change.

**Lock device drafts** pauses automatic saving and removes the key from this screen. Leaving the assessment or signing out also locks it. Confirmed server saves clear the local draft entries while retaining the password setup for reuse. Browser storage can be cleared or evicted; keep encrypted recovery downloads for important unsent work. Full offline application reopening is not available yet: refresh recovery requires a connection to the local CAOSCE server.

## 12. Admit a candidate

Open marking first to validate and freeze the examination setup. Choose **Delivery**, select the examination and candidate, then confirm the identity and device checks after performing them. Enter an approved device reference (for example, a school lab computer label) and a reason. Choose **Issue private candidate code** and confirm.

The private code is shown once. Share it only with the candidate and use **Hide private code** before taking screenshots or showing the screen to others. The candidate also needs their assigned examination number and the **Open candidate sign-in** link. If a code response is lost, refresh admission status before issuing a replacement. Reissuing replaces the old code and signs out earlier candidate sessions; it does not restart their attempt or pause its timer.

The default is 25 candidate sessions per examination, with access codes valid for eight hours. These settings are configurable by the operator and have not been load-tested. Staff approval records the device checks; the system does not verify the hardware itself.

## 13. Use the candidate station screen

The candidate opens the provided link, enters their examination number and private code, and chooses **Enter examination**. Each sign-in replaces that candidate's earlier session. Choose **Start station** when instructed: this starts the server timer and reveals the current station's candidate instructions.

For an assessed station, type the response and choose **Save station response**. Wait for **Response saved to the server**. This is an explicit save; candidate text is not automatically saved into the examiner's offline vault. Refreshing restores the last server-saved response. If an action is not confirmed, use **Retry candidate action** to retry the same request safely.

**Finish station** finalizes the response and moves to the next station. Check carefully before confirming: finalized responses cannot be changed here. Start the next station when instructed. A rest station accepts no response and ends when its timer expires. Once all stations are finalized, the page shows **Stations complete**; this does not publish results.

The server decides whether time has expired. During a connection problem, keep the tab open; the timer continues, and text not saved before the server deadline will not be accepted afterwards. An unsaved previous-station copy may remain in the page for review, but it is not an accepted late response. Signing out or closing the browser does not pause the timer.

## 14. Control an individual candidate timer

In **Delivery**, select the candidate and choose **Refresh delivery status**. Enter a reason for the control and confirm the requested change. **Pause candidate timer** freezes remaining time; **Resume candidate timer** starts it again. **Extend candidate time** adds the number entered under **Additional seconds**. A timer that has already expired cannot be extended backwards. Refresh before acting on the next station.

If a timer action is not confirmed, use **Retry candidate timer action** before applying another control. This prevents a repeated extension from adding time twice. These candidate controls are separate from the marking pause/resume buttons, which affect examiner saves only.

**Revoke candidate access** signs the candidate out but leaves a running timer running. **Cancel candidate attempt** ends the whole attempt, revokes access and retains saved history. Cancellation requires confirmation and cannot be undone through this release. It does not automatically mark the candidate absent or remove required examiner assessments. Marking cannot close until started candidate attempts are finished or explicitly cancelled and all expected examiner assessments are submitted.

## 15. Choose the correct station type

In **Stations**, choose **Procedure station** when an examiner observes the student and grades a checklist. Add the checklist items and allocate the required examiner(s). On the candidate screen this station shows instructions and a timer, without a written-answer box.

Choose **Question station** when the student answers on the computer. Enter the question under **Question prompt and instructions**, then save. No checklist or checklist examiner allocation is required. The student starts the station, types their answer, chooses **Save station response**, and finishes before the timer ends. Saved answers are retained; question marking and result calculation are still to be added.

Older rest breaks and examinations already underway retain their saved configuration.

## 16. Review a Question-station answer

Choose **Question review**, select the examination, then select a finalized answer. Read the question and the student's saved answer. Enter your proposed score, the provisional maximum and feedback. Choose **Save provisional review**. **Question review history** keeps earlier revisions.

These are provisional reviews, not published or final marks. Procedure stations still use the examiner checklist under marking. If a review save is unconfirmed, choose **Retry question review save** before changing it. Reviews need a connection and are not stored as offline drafts.

## 17. Automatically mark a Question station

In **Stations**, choose **Question station**, enter the question, fill **Choice A** through **Choice D**, select the **Correct answer**, and set **Marks available**. Save before opening the examination.

The student selects one answer and chooses **Save selected answer**, then **Finish station**. The software awards full marks for the correct choice and zero for an incorrect or unanswered choice. When time expires, it uses the last answer saved to the server.

Open **Question review**, choose the examination and finalized answer, and read **Automatic score**. You do not enter a manual score for these questions. Procedure stations remain examiner-graded with checklists. Final overall results and publication are still being developed.

## 18. See working results

Choose **Results** and select the examination. The screen shows each student's automatic Question total and any missing marks. Search by name or examination number. Open **View station marks** to see the examiner's submitted Procedure checklist percentages and each Question score.

For dual marking, both examiner scores are shown separately. Critical checklist flags are highlighted for review. Missing marks are not counted as zero. **Marks complete** does not mean an approved pass or published result; overall weighting and approval remain to be configured. Choose **Refresh results** after more marks are submitted.

## 19. Download working marks

Open **Results**, choose the examination and select **Download full summary (CSV)** for student totals or **Download station marks (CSV)** for individual station/examiner marks. Both downloads include the full current examination roster, even when you have searched for one student on screen.

Files are labelled **WORKING - NOT APPROVED**. Missing marks remain blank; actual zero scores remain zero. Procedure examiner scores remain separate from automatic Question scores. Each download has a reference recorded in the audit history. These downloads do not approve or publish results.

## 20. Result statistics and a branded PDF sheet

Open **Results**. Blue shows fully submitted candidate results, green shows passes and red shows failures. The pass mark is **50%** by default, using each station's configured weight. Incomplete results stay pending. Pass/fail percentages refer to graded results, while the submitted percentage refers to the enrolled roster.

Open **Institution branding and result sheet settings**, enter your institution name, optional address/subtitle/logo and save. Choose **Download result sheet (PDF)**. It contains the institution header and columns for serial number, candidate name, matric number, completed station marks, total percentage and remarks. The PDF remains a working report until result approval/publication is implemented.

## 21. Several examiners at one Procedure station

Allocate the examiners to the same Procedure station; different examiners may grade different students there. Each student is graded **once per station**. After submission, another examiner cannot grade that student again at the same station. Do not confuse the number of Procedure stations with the number of examiners in its pool. Old independent dual-grading instructions above no longer apply.

## 22. Save and reuse questions

Open **Question bank**. Enter a question code, title and programme, write the prompt and four answer choices, select the correct answer and marks, then choose **Save bank question**.

To use it, open **Stations**, choose a draft examination, select the saved question under **Create Question station from bank**, check its station code, name, order, time and weight, then choose **Copy question to station**. Bank edits later will not change this examination copy. Procedure stations still use examiner checklists.

Use the bank search, programme and status filters to find saved questions. **Edit bank** changes the saved question, **History bank** shows earlier versions, and **Archive bank** prevents new copies while keeping existing examination copies intact.

## 23. Create a station, then configure it

Open **Stations**, choose a draft examination and use **Create station**. Enter the station details and select **Save station**. Procedure stations can be saved with no checklist items or examiner assignments.

Choose **Station configuration**, then **Configure** beside the saved station. Add its checklist items and select **Save station changes**. Assign examiners using the examiner controls in the station register within Station configuration. A Procedure station can have several examiners, while each student still receives only one final grade at that station.

The configuration check identifies missing checklist items or examiners. Marking cannot open until required station configuration is complete. Question stations continue to use automatic MCQ marking and require no examiner checklist.

## 24. Register a list of candidates

Open **Candidates** and select **Download candidate template**. Fill the five columns and save the file as **CSV UTF-8**. Upload it under **Candidate CSV file**, then select **Preview candidate import**.

Review the list. If errors appear, correct the original file and upload it again. When all rows are valid, select **Import validated candidates** and confirm the count. The success message includes an import reference. Candidates still need to be assigned to their examination under **Assignments**.

If the connection drops while importing, keep this page open and choose **Retry candidate import**. It safely retrieves the same result. Use no more than 500 candidates and 120 KB per file.

## 25. Find candidates in large lists

In **Candidates**, search by name, matriculation number or level. You can also filter by programme, status and academic session. Use **Previous candidate page** and **Next candidate page** to browse the full matching list.

In **Assignments**, choose an examination and use **Find candidate to assign**. The list shows matching active candidates who are not already assigned. Use the eligible-page buttons if needed, select the candidate, enter an examination number and choose **Assign candidate**.

## 26. Assign a list of candidates to an examination

Open **Assignments** and select a draft examination. Choose **Download assignment template**, enter each registered candidate's matriculation number and examination number, and save as **CSV UTF-8**.

Upload the file under **Assignment CSV file** and choose **Preview assignment import**. Review names, numbers and any errors. Correct errors in the original file and upload again. When ready, choose **Import validated assignments** and confirm. The roster refreshes after saving.

Use no more than 500 rows and 120 KB. If the connection drops while saving, keep the page open and use **Retry assignment import**. It retrieves the original result without duplicate assignments.

## 27. Recover a candidate answer after reload

The candidate page prepares encrypted device saving after login. If the browser reloads, enter the private access code under **Saved answer recovery** and choose **Unlock saved answers**. A saved answer can recover only while that same station is still open. The timer continues while unlocking.

An ended station cannot reopen. If the page reports a conflict, **Keep server answer** explicitly discards this tab's unconfirmed copy and keeps the saved server answer. Ask the invigilator before discarding work you still need. Device storage must work before answering; keep the page open if a storage error appears.

## Prepare a team rotation plan

In Delivery, select an unopened draft examination. Under Team rotation plans, enter a team name and select up to six enrolled candidates at distinct starting stations. Save to see their six ten-minute rotations. Edit or archive the plan before opening the exam. A saved plan does not start candidates or connect station laptops; those controls are still being built.

## Start a prepared team together - release 0.20

Create a complete six-person plan before opening marking. Open the examination, admit each candidate and have all six sign in, unlock encrypted saving and wait at their planned starting station. In Delivery, refresh team plans and select Start team together. Confirm readiness; the clock starts immediately for everyone. If the response is lost, use Retry original team start. Never create a new start to recover a response. Laptops are not yet paired to physical stations, so this remains a logical team start pending physical hand-off controls.

## Follow the station route - release 0.21

The candidate page shows the physical starting/current station and the next scheduled station. The six station tiles show visit order; they cannot be clicked to go backward or forward. At zero, the old prompt and answer choices disappear. Follow the invigilator and the movement guidance. If disconnected, the next-stop label follows the last confirmed route; it does not prove the live schedule has waited. Reconnect for current status. After the final station, wait for server completion confirmation instead of returning to Station 1.

## Pair station laptops and move candidates - release 0.22

Save a new team with Require paired station browsers enabled. Issue each station a code in Delivery and enter it on that laptop through Pair this station browser on the candidate page. Pair all six before sign-in. Candidates sign in at their planned starting stations. After rotation, the old browser shows a hand-off screen: sign out for the next candidate, move and sign in at the next paired laptop. Time keeps running. Re-pairing is allowed only before the team starts; mid-exam replacement still requires a future assisted-recovery feature. Existing logical plans are not silently changed.
