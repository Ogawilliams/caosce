"use client";
import { useEffect, useState } from "react";
import { LiveMonitor } from "./live-monitor";
import { TeamPlans } from "./team-plans";
import { api, ApiError } from "./api";
type Candidate = {
  candidate_id: string;
  full_name: string;
  examination_number: string;
  admitted: boolean | null;
  admission_version: number | null;
  expires_at: string | null;
  device_reference: string | null;
  attempt_id: string | null;
  phase: string | null;
  attempt_version: number | null;
  current_position: number | null;
};
type Overview = {
  examination: {
    id: string;
    title: string;
    status: string;
    devicePolicy: string;
  };
  candidates: Candidate[];
  limits: { sessions: number; hours: number };
};
type Control = {
  attemptId: string;
  version: number;
  operationId: string;
  action: string;
  reason: string;
  seconds?: number;
};
export function CandidateDelivery({
  exams,
}: {
  exams: { id: string; title: string }[];
}) {
  const [id, setId] = useState("");
  const [candidateId, setCandidateId] = useState("");
  const [data, setData] = useState<Overview | null>(null);
  const [busy, setBusy] = useState(false);
  const [identity, setIdentity] = useState(false);
  const [device, setDevice] = useState(false);
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [seconds, setSeconds] = useState(60);
  const [issued, setIssued] = useState<{
    expires_at: string;
  } | null>(null);
  const [pending, setPending] = useState<Control | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const candidate = data?.candidates.find(
    (c) => c.candidate_id === candidateId,
  );
  useEffect(() => {
    let active = true;
    setData(null);
    setCandidateId("");
    setIssued(null);
    setError("");
    setNotice("");
    if (id)
      api(`examinations/${id}/delivery`)
        .then((r) => {
          if (active) setData(r);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [id]);
  useEffect(() => {
    setIssued(null);
    setIdentity(false);
    setDevice(false);
    setReference("");
    setReason("");
  }, [candidateId]);
  async function refresh() {
    if (id) setData(await api(`examinations/${id}/delivery`));
  }
  async function admit() {
    if (
      !candidate ||
      !data ||
      !identity ||
      !device ||
      reference.trim().length < 3 ||
      reason.trim().length < 3
    ) {
      setError(
        "Confirm identity and device checks, then enter the device reference and a reason.",
      );
      return;
    }
    if (
      !window.confirm(
        "Approve candidate admission? Any earlier candidate session will be replaced. The existing attempt and timer will continue.",
      )
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    setIssued(null);
    try {
      const code = await api(
        `examinations/${id}/candidates/${candidateId}/admission`,
        {
          method: "POST",
          body: JSON.stringify({
            version: candidate.admission_version ?? 0,
            identityVerified: true,
            deviceApproved: true,
            devicePolicy: data.examination.devicePolicy,
            deviceReference: reference,
            reason,
          }),
        },
      );
      setIssued({ expires_at: code.expires_at });
      setIdentity(false);
      setDevice(false);
      setNotice(
        "Candidate admitted. They can sign in with their matric number on their examination laptop.",
      );
      await refresh();
    } catch (e) {
      setError(
        `${(e as Error).message} If approval was not confirmed, refresh admission status before approving again.`,
      );
    } finally {
      setBusy(false);
    }
  }
  async function revoke() {
    if (!candidate?.admission_version || reason.trim().length < 3) {
      setError("Enter a reason before revoking access.");
      return;
    }
    if (
      !window.confirm(
        "Revoke this candidate's access and sign them out? A running timer will continue unless you separately pause or cancel the attempt.",
      )
    )
      return;
    setBusy(true);
    setError("");
    setIssued(null);
    try {
      await api(
        `examinations/${id}/candidates/${candidateId}/admission/revoke`,
        {
          method: "POST",
          body: JSON.stringify({
            version: candidate.admission_version,
            reason,
          }),
        },
      );
      await refresh();
      setNotice("Candidate access revoked.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function send(control: Control) {
    setBusy(true);
    setError("");
    setPending(control);
    try {
      const { attemptId, ...body } = control;
      await api(`examinations/${id}/attempts/${attemptId}/control`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setPending(null);
      await refresh();
      setNotice(
        `Candidate timer action ${control.action.toLowerCase()} confirmed.`,
      );
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) setPending(null);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function control(action: string) {
    if (
      !candidate?.attempt_id ||
      !candidate.attempt_version ||
      reason.trim().length < 3
    ) {
      setError(
        "Select an attempt and enter a reason of at least three characters.",
      );
      return;
    }
    if (
      action === "CANCEL" &&
      !window.confirm(
        "Cancel this candidate's entire attempt? Saved history will remain, access will be revoked and this release cannot restart it.",
      )
    )
      return;
    if (
      action !== "CANCEL" &&
      !window.confirm(
        `${action === "PAUSE" ? "Pause" : action === "RESUME" ? "Resume" : `Add ${seconds} seconds to`} the station timer for ${candidate.full_name}?`,
      )
    )
      return;
    void send({
      attemptId: candidate.attempt_id,
      version: candidate.attempt_version,
      operationId: crypto.randomUUID(),
      action,
      reason,
      ...(action === "EXTEND" ? { seconds } : {}),
    });
  }
  return (
    <div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <section>
        <h2>Candidate admission and delivery</h2>
        <p>
          Open examiner marking first to validate and freeze station setup.
          Candidate timers run independently of marking pause/resume.
        </p>
        <label>
          Examination for delivery
          <select
            aria-label="Examination for delivery"
            value={id}
            disabled={busy || !!pending}
            onChange={(e) => setId(e.target.value)}
          >
            <option value="">Select an examination</option>
            {exams.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title}
              </option>
            ))}
          </select>
        </label>
      </section>
      {data && (
        <>
          <LiveMonitor key={`monitor-${id}`} examId={id} />
          <TeamPlans
            key={id}
            examId={id}
            status={data.examination.status}
            candidates={data.candidates}
            onStarted={refresh}
          />
          <section className="station-section">
            <h2>Admission checks</h2>
            <p>
              Recorded device policy:{" "}
              {data.examination.devicePolicy.replaceAll("_", " ")}. Confirm that
              your institution's device checks have been performed; this screen
              records staff approval and does not verify device hardware.
            </p>
            <p className="muted">
              Configured limit: {data.limits.sessions} concurrent candidate
              sessions per examination. Admissions expire after{" "}
              {data.limits.hours} hours. These limits are not a verified
              load-capacity claim.
            </p>
            <label>
              Candidate for delivery
              <select
                aria-label="Candidate for delivery"
                value={candidateId}
                disabled={busy || !!pending}
                onChange={(e) => setCandidateId(e.target.value)}
              >
                <option value="">Select a candidate</option>
                {data.candidates.map((c) => (
                  <option key={c.candidate_id} value={c.candidate_id}>
                    {c.full_name} · {c.examination_number}
                  </option>
                ))}
              </select>
            </label>
            {candidate && (
              <>
                <p>
                  Access: {candidate.admitted ? "Issued" : "Not active"}
                  {candidate.expires_at
                    ? ` · Expires ${new Date(candidate.expires_at).toLocaleString()}`
                    : ""}{" "}
                  · Attempt: {candidate.phase ?? "Not started"}
                </p>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={identity}
                    disabled={busy || !!pending}
                    onChange={(e) => setIdentity(e.target.checked)}
                  />
                  I verified this candidate's identity
                </label>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={device}
                    disabled={busy || !!pending}
                    onChange={(e) => setDevice(e.target.checked)}
                  />
                  I approved this device under the recorded policy
                </label>
                <label>
                  Approved device reference
                  <input
                    aria-label="Approved device reference"
                    maxLength={120}
                    value={reference}
                    disabled={busy || !!pending}
                    onChange={(e) => setReference(e.target.value)}
                  />
                </label>
                <label>
                  Reason for candidate action
                  <textarea
                    aria-label="Reason for candidate action"
                    maxLength={500}
                    rows={2}
                    value={reason}
                    disabled={busy || !!pending}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                <div className="actions">
                  <button
                    className="primary"
                    disabled={
                      busy ||
                      !!pending ||
                      !identity ||
                      !device ||
                      ["FINISHED", "CANCELLED"].includes(candidate.phase ?? "")
                    }
                    onClick={() => void admit()}
                  >
                    Approve candidate admission
                  </button>
                  <button
                    disabled={busy || !!pending || !candidate.admitted}
                    onClick={() => void revoke()}
                  >
                    Revoke candidate access
                  </button>
                </div>
                {issued && (
                  <div className="notice" role="status">
                    <p>
                      Candidate admission approved. Direct the candidate to the
                      correctly paired station laptop and ask them to enter
                      their matric number. No examination ID, examination number
                      or private code is needed.
                    </p>
                    <button onClick={() => setIssued(null)}>
                      Dismiss admission confirmation
                    </button>
                  </div>
                )}
                {candidate.attempt_id &&
                  !["FINISHED", "CANCELLED"].includes(
                    candidate.phase ?? "",
                  ) && (
                    <>
                      <h3>Individual candidate timer</h3>
                      <p>
                        Phase: {candidate.phase} · Current station position:{" "}
                        {candidate.current_position} · Revision{" "}
                        {candidate.attempt_version}
                      </p>
                      <p>
                        Fixed circuit: 6 stations, 10 minutes each. Timers
                        cannot be paused or extended.
                      </p>
                      <div className="actions">
                        <button
                          disabled={
                            busy ||
                            !!pending ||
                            ["FINISHED", "CANCELLED"].includes(
                              candidate.phase ?? "",
                            )
                          }
                          onClick={() => control("CANCEL")}
                        >
                          Cancel candidate attempt
                        </button>
                      </div>
                    </>
                  )}
              </>
            )}
            <div className="actions">
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await refresh();
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Refresh delivery status
              </button>
              {pending && (
                <button disabled={busy} onClick={() => void send(pending)}>
                  Retry candidate timer action
                </button>
              )}
            </div>
            {pending && (
              <p className="notice">
                Timer action not confirmed. Retry the original action before
                applying another control.
              </p>
            )}
          </section>
          <section className="station-section">
            <h2>Candidate progress</h2>
            <ul className="register">
              {data.candidates.map((c) => (
                <li key={c.candidate_id}>
                  <strong>{c.full_name}</strong>
                  <p>
                    {c.examination_number} · {c.phase ?? "Not started"} ·
                    Device: {c.device_reference ?? "Not checked"}
                  </p>
                </li>
              ))}
            </ul>
            <p className="muted">
              Refresh for current status. Expired running stations are finalized
              using server time. For paired teams, supervise movement and
              re-login at the next station; the original deadlines continue.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
