# Examination → station creation → station configuration (0.25)

## 1. Create the examination

Save the examination draft. CAOSCE opens Stations with that examination already selected. For an existing examination, use **Set up stations for [examination]** in the examination register, or select it in Stations.

## 2. Create the station basics

Enter these in order:

1. **Station type:** Procedure or Question.
2. **Station name.**
3. **Station code:** unique within the examination.
4. **Station number:** choose an unused position appropriate to its type.

Procedure positions are 1, 3 and 5; Question positions are 2, 4 and 6. The selector fills the first free valid number and offers only unused positions. It fills numbering gaps instead of assuming that the next position is the highest existing position plus one. When all three positions for a type are occupied, creation for that type is disabled.

**Create station** saves just these basics so you can continue creating stations. **Create and configure** saves them and immediately opens that station's configuration. No questions, answer keys, checklists, competencies, marks or examiner assignments are required on this creation form. Every station is fixed at ten minutes.

The new minimal API is POST /api/examinations/:id/stations/shell with code, name, stationType and position. It is administrator-only, strict about unknown fields, draft-only and transactionally audited. Existing fully configured station creation remains supported for compatibility and Question-bank copies.

## 3. Configure each station

Select **Configure [code]** beside the saved station.

### Procedure station

Add candidate/examiner instructions, the checklist steps, binary/rating marks, relative checklist weights and any critical-fail rules. Set **Maximum mark for this station** and the station's **relative result weight**. Expand examiner setup if necessary, add examiners to the examination, then allocate them in the Procedure station card.

The maximum is configurable from 1 to 1,000 and defaults to 100 for compatibility. That default is a software setting, not a claim that the Council mandates a 100-mark station. Existing checklist weighting continues to calculate the station percentage; the percentage is converted to marks out of the configured maximum, rounded to two decimals. For example, 75% at a maximum of 40 gives 30/40. The maximum does not replace the relative result weight.

The maximum is saved in the station revision and frozen assessment snapshot. Submitted calculations now retain score and maximumScore alongside the existing percentage. Existing finalized assessments are not rewritten; older Procedure calculations without those fields retain their percentage/out-of-100 interpretation. Working results and branded result-sheet station cells show configured non-100 maxima without changing the station-weighted overall percentage or 50% default pass rule.

### Question station

Enter the first question prompt, four answer choices, the private correct-answer key and the marks available. Use **Add another question** for additional questions in the same station. The **Station maximum mark** updates from the sum of all question marks. It cannot be entered as a conflicting independent total. Set the Question station's relative result weight separately.

Question configuration hides Procedure examiner instructions and the examiner-preparation panel. It has no examiner allocation. Optional bank-based station creation is kept in an expandable advanced section on the configuration overview; manual station creation stays minimal.

## Readiness and safeguards

Blank Question shells have no prompt or answer key. Blank Procedure shells have no checklist or examiner pool. They are deliberately incomplete drafts. The readiness report remains visible below the station setup work, and marking cannot open until all six stations, rosters and required allocations pass the existing checks.

Station configuration remains draft-only. Each save creates an immutable revision; existing live attempts and submitted assessments are not reconfigured. Migration 020 adds stations.maximum_mark and backfills existing keyed Question totals from their saved keys while preserving historical revisions and scores. Exactly six alternating stations, 600 seconds per visit, automatic locking/progression and no back-navigation remain unchanged.

## Verification

The browser workflow creates an examination and verifies automatic navigation with the examination selected; creates a Question shell without grading fields; configures two questions totalling five marks; creates a Procedure shell and saves a 50-mark checklist; checks database persistence, an out-of-50 scoring preview and the next available even position. It also checks 390px layout. API checks reject duplicate positions/codes, wrong parity and extra timing fields. Assessment tests verify a 75% submitted checklist freezes 30/40 marks, and result-sheet tests preserve the weighted total while displaying that configured maximum.
