# Procedure and Question stations - release 0.8

Release 0.10 adds [automatic multiple-choice Question scoring](AUTOMATIC_QUESTIONS.md). New Question setup in the UI uses an answer key; earlier text-response/provisional-review descriptions apply to retained legacy configurations. Procedure checklist marking is unchanged.

Release 0.9 adds [provisional administrator review of finalized Question answers](QUESTION_REVIEWS.md). Official Question marking and results remain pending; earlier statements about unavailable review describe the previous release.

There are two examination station types:

- **Procedure station:** a candidate performs a practical task. Assigned examiners use the saved binary/rating checklist, with single or dual marking according to the examination. New candidate attempts display the instructions and timer, with no answer editor. Candidates may finish their station period, but this does not submit or replace examiner marks.
- **Question station:** a candidate reads the saved question prompt and enters a written response. This first version supports one free-text prompt per station (the prompt may contain numbered subquestions), with a single answer field limited to 8,000 characters. Explicit save/finish, server timers, immutable final responses and request retries apply. It has no procedure checklist, examiner allocation or checklist scoring weight. Written answers are retained but remain ungraded; automatic marking and staff answer review are pending.

In Stations, select Procedure station or Question station. For Question station, enter the question in **Question prompt and instructions**. Candidate prompts are hidden until the station starts. Private examiner instructions are never included in candidate delivery. Question-only examinations can pass opening checks without checklist examiner allocations. Closing still checks started candidate attempts and every required procedure assessment; closing does not calculate question marks or publish results.

## Persistence and compatibility

Migration 006 extends existing constraints without rewriting records or immutable revisions. `ASSESSED` remains the internal storage/API code for Procedure stations, and `QUESTION` identifies Question stations. Existing REST entries are retained as legacy scheduling breaks, not offered when creating a new station in the UI. Legacy REST API support remains for compatibility. A station with active examiner allocations cannot change to Question until those allocations are removed. Changes are permitted only while the examination is a draft and always create a new revision.

New candidate station snapshots include `responseMode` (`TEXT` for Question, `NONE` otherwise). The server rejects procedure SAVE requests and nonempty procedure FINISH responses, even if a client bypasses the UI. Snapshots from before release 0.8 retain their original response behavior and previously saved text; the migration does not reinterpret an examination already underway. They can finish using their historical configuration. New attempts use the corrected distinction.

Candidate concurrency, device and navigation defaults remain configurable. This release does not add question banks, multiple-choice answer keys, automated scores, question moderation, overall results or candidate offline autosave. Examiner encrypted draft recovery is unchanged.
