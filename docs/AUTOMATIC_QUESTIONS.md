# Automatic multiple-choice Question scoring - release 0.10

Release 0.11 adds a read-only [working results overview](RESULTS_OVERVIEW.md), combining the display of automatic Question totals and separate examiner-submitted Procedure marks. Official overall aggregation and publication remain pending.

The examination has two station workflows: **Procedure** is graded by an examiner using the checklist; **Question** is scored by the software using a configured correct-answer key. The user's approved Question answer format is multiple choice.

## Configure and sit a Question station

In Stations, select Question station. Enter the question prompt, four distinct choices A-D, correct choice and marks available (1-1000; visible default 1). Save before opening the examination. This version supports one single-choice question per station. A correct selection receives all available marks; an incorrect or unanswered question receives zero. There is no negative marking or partial credit. More questions can be configured as separate stations; a reusable bank and multiple questions within a station remain pending.

Candidates start the station, select one choice, save explicitly and finish. Saved choice survives a reload. Answer keys are never returned through candidate delivery, and choices/prompt are hidden until start. Candidates do not submit scores or correct-answer keys. The server validates choices against the frozen station version. Finishing calculates and stores the score in the same transaction as finalization and its audit events. When time expires, only the last server-saved choice is scored; an unsaved or late selection cannot replace it. Timeout materializes on the next candidate/status/control request, as with existing timers. Signing out does not pause the clock.

In Question review, administrators can see **Automatic score** for a finalized multiple-choice answer. This calculation cannot be replaced by a manual review score. Scores are stored individually with maximum marks and algorithm identifier MCQ_EXACT_V1. Overall examination aggregation, moderation, pass/fail and publication remain separate unfinished features; candidates do not receive marks yet.

## Compatibility and persistence

Migration 008 adds nullable station mcq configuration and append-only question_auto_scores. Existing users, stations, responses, immutable revisions and provisional reviews are retained. Answer keys freeze in candidate station snapshots, alongside the existing station revision reference. Candidate JSON strips the correctOptionId; staff-only configuration/results can inspect the key. Database triggers reject score updates/deletes and inserts inconsistent with the frozen key or finalized response. The auto-score audit contains score/maximum/algorithm, without student answer text.

Existing text-only Question configurations and API clients remain supported for compatibility: the API mcq field is optional, so unkeyed legacy text answers continue the prior provisional-review workflow and do not receive invented automatic scores. New Question creation/editing through the UI always requires four choices and a key. Administrators should convert any unopened legacy Question drafts before using them as automatic MCQs. Already-started examinations retain their original snapshots and cannot be silently regraded by this release. A manual review cannot override an automatically marked answer through the API.

Station create/update mcq format: {options:[{id:"A",label:"..."}, ...B,C,D],correctOptionId:"B",maximumScore:5}. Identifiers and distinct trimmed choice labels are validated; Procedure/rest stations reject nonnull keys. Candidate SAVE/FINISH response is the selected option identifier, or an empty string for unanswered. Client score fields and unrecognized option identifiers are rejected. Exact operation retries return the original receipt without another score row.

Candidate offline recovery, marking schemes with partial/negative credit, multiple-select questions, Question banks, result publication and institutional load/security/clock-recovery acceptance remain pending. This is a development release, not ready for live examinations.
