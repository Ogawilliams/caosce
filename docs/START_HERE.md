# CAOSCE: start here

Open http://localhost:3000 and sign in with your staff account. This is still a development version: practise with fictional candidates before arranging formal centre acceptance testing.

## Prepare an examination

1. **Examinations:** create a draft with the examination title, programme and academic session. Stations opens automatically with this examination selected.
2. **Candidates / Examiners:** register your candidates and examiners. In **Assignments**, choose the draft examination, tick candidates, enter their examination numbers and select **Add selected candidates**. The programme and academic session must match.
3. **Stations:** choose the type, enter the name and code, and select an unused number. Use **Create station** or **Create and configure**. Create exactly six stations. Stations **1, 3 and 5 are Procedure**; **2, 4 and 6 are Question**. Every station lasts **ten minutes**. In Station configuration, add the Procedure checklist. Use **Add examiner to examination**, then allocate them from the Procedure station card below. A station may have several examiners, but each candidate receives only one final grade there.
4. In **Station configuration**, set each Procedure station's maximum mark and checklist. Configure each Question station with its question prompt, four choices, correct answer and marks. **Add another question** puts more questions inside the same ten-minute station. You can also reuse a Question-bank entry. Set each station's result weight.
5. **Delivery:** save a six-candidate team with a different starting station for each candidate. For a physical run, leave **Require paired station browsers** enabled. Issue the six station pairing codes and pair each laptop's candidate browser with its own code. Use separate laptops/browser profiles, and keep the codes private.

## Run a practice circuit

1. Check the station readiness report. In **Marking**, open the examination to freeze its setup.
2. In **Delivery**, verify each candidate's identity and approved laptop, issue their private access code, and give it to that candidate privately.
3. Each candidate signs in at their assigned starting laptop and unlocks encrypted saving. Once all six are ready, select **Start team together**.
4. Examiners open their assigned Procedure checklist, tick or allocate marks, check the save confirmation and submit the final assessment. Question answers save automatically and are marked by the software when the station ends.
5. At zero, the station locks. Supervise sign-out, movement to the next physical station, and sign-in with the same private access code. The original clock keeps running. Nobody returns to an expired station or receives fresh time after signing in again.

The **Live examination monitor** in Delivery shows the current saved station, deadline and progress. It refreshes automatically. A saved session does not prove that a laptop is online.

## If a laptop fails

Ask the administrator to use **Replace failed laptop** in that team's Station laptop pairing section. Record the reason, confirm, pair the backup browser with the new code, and sign the candidate in again. Server-saved answers remain available, and the original deadline continues. Work that never reached the server may be lost; expired answers cannot be submitted later.

## View working results

Open **Results** and select the examination. Completed results use each station's configured weight and a default **50% pass mark**. Incomplete results remain pending. Download the summary CSV, station-marks CSV or branded PDF sheet. Configure the institution name and result-sheet branding in the expandable settings.

These are working results. Formal approval, publication and audited amendments are still pending implementation.

## Before real examinations

The institution must complete wired-LAN load testing, managed kiosk/device checks, trusted HTTPS deployment, backup restoration and operational acceptance. Full offline question delivery and trusted late-answer recovery are not implemented. The detailed remaining work is tracked in [READINESS.md](READINESS.md).

For the exact selection and examiner-allocation steps, see [ASSIGNMENT_WORKFLOWS.md](ASSIGNMENT_WORKFLOWS.md).

The revised station workflow is explained in [STATION_SETUP_WORKFLOW.md](STATION_SETUP_WORKFLOW.md).
