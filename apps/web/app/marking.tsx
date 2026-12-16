"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
import { Pending, RecoveryDraft, validateRecovery } from "./draft-recovery";
import { RecoveryControls } from "./recovery-controls";
import { AutomaticDrafts, DeviceController } from "./automatic-drafts";
type ExamOption = { id: string; title: string };
type Overview = {
  exam: {
    id: string;
    title: string;
    status: string;
    version: number;
    marking_opened_at: string | null;
    allow_examiner_comments: boolean;
  };
  stations: {
    id: string;
    code: string;
    name: string;
    expected: number;
    submitted: number;
    drafts: number;
  }[];
  expected: number;
  submitted: number;
  drafts: number;
};
export function MarkingControls({
  exams,
  onChanged,
}: {
  exams: ExamOption[];
  onChanged: () => Promise<void>;
}) {
  const [id, setId] = useState(""),
    [overview, setOverview] = useState<Overview | null>(null),
    [reason, setReason] = useState(""),
    [comments, setComments] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [pending, setPending] = useState<{
      version: number;
      operationId: string;
      action: string;
      reason: string;
      allowComments?: boolean;
    } | null>(null);
  useEffect(() => {
    let active = true;
    setOverview(null);
    setReason("");
    setError("");
    setNotice("");
    setPending(null);
    if (id)
      api(`examinations/${id}/marking`)
        .then((r) => {
          if (active) setOverview(r);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [id]);
  async function refresh() {
    setBusy(true);
    setError("");
    try {
      setOverview(await api(`examinations/${id}/marking`));
      setPending(null);
      await onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function send(body: NonNullable<typeof pending>) {
    setBusy(true);
    setPending(body);
    setError("");
    setNotice("");
    try {
      await api(`examinations/${id}/marking/control`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setPending(null);
      setOverview(await api(`examinations/${id}/marking`));
      await onChanged();
      setNotice(
        `Marking ${body.action === "OPEN" ? "opened" : body.action === "PAUSE" ? "paused" : body.action === "RESUME" ? "resumed" : "closed"}.`,
      );
      setReason("");
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) setPending(null);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function control(action: string) {
    if (!overview || reason.trim().length < 3) {
      setError("Enter a reason of at least three characters.");
      return;
    }
    const message =
      action === "OPEN"
        ? `Open examiner marking for ${overview.exam.title}? Candidate and station setup will be locked. Candidates can be admitted separately in Delivery.`
        : action === "CLOSE"
          ? "Close marking? All expected assessments must be submitted. Reopening and score amendments are not available yet."
          : `${action === "PAUSE" ? "Pause" : "Resume"} examiner marking?`;
    if (!window.confirm(message)) return;
    void send({
      version: overview.exam.version,
      operationId: crypto.randomUUID(),
      action,
      reason,
      ...(action === "OPEN" ? { allowComments: comments } : {}),
    });
  }
  return (
    <div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      <section>
        <h2>Examiner marking controls</h2>
        <label>
          Examination for marking
          <select
            aria-label="Examination for marking"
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
        <p className="muted">
          Open marking only after candidates, checklists and examiner
          allocations are complete. Opening locks setup. These controls do not
          start candidate station timers. Use Delivery to admit candidates and
          control individual timers.
        </p>
      </section>
      {id && !overview && !error && (
        <p role="status">Loading marking status…</p>
      )}
      {overview && (
        <>
          <section className="station-section">
            <h2>Marking status: {overview.exam.status}</h2>
            <p>
              {overview.submitted} of {overview.expected} expected assessments
              submitted · {overview.drafts} draft(s)
            </p>
            <p className="muted">
              Counts show assessment completion, not approved or published
              examination results.
            </p>
            <label>
              Reason for marking action
              <textarea
                aria-label="Reason for marking action"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={1000}
                rows={2}
                disabled={busy || !!pending}
              />
            </label>
            {overview.exam.status === "DRAFT" && (
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={comments}
                  disabled={busy || !!pending}
                  onChange={(e) => setComments(e.target.checked)}
                />
                Allow examiner comments
              </label>
            )}
            <div className="actions control-actions">
              {overview.exam.status === "DRAFT" && (
                <button
                  className="primary"
                  disabled={busy || !!pending}
                  onClick={() => control("OPEN")}
                >
                  Open examiner marking
                </button>
              )}
              {overview.exam.marking_opened_at &&
                overview.exam.status === "ACTIVE" && (
                  <button
                    disabled={busy || !!pending}
                    onClick={() => control("PAUSE")}
                  >
                    Pause marking
                  </button>
                )}
              {overview.exam.marking_opened_at &&
                overview.exam.status === "PAUSED" && (
                  <button
                    className="primary"
                    disabled={busy || !!pending}
                    onClick={() => control("RESUME")}
                  >
                    Resume marking
                  </button>
                )}
              {overview.exam.marking_opened_at &&
                ["ACTIVE", "PAUSED"].includes(overview.exam.status) && (
                  <button
                    disabled={
                      busy ||
                      !!pending ||
                      overview.submitted !== overview.expected ||
                      overview.drafts > 0
                    }
                    onClick={() => control("CLOSE")}
                  >
                    Close marking
                  </button>
                )}
              <button disabled={busy} onClick={() => void refresh()}>
                Refresh marking status
              </button>
              {pending && (
                <button disabled={busy} onClick={() => void send(pending)}>
                  Retry marking action
                </button>
              )}
            </div>
            {pending && (
              <p role="status">
                The last action has not been confirmed. Retry the same action or
                refresh the server status.
              </p>
            )}
          </section>
          <section className="station-section">
            <h2>Station completion</h2>
            <div className="station-cards">
              {overview.stations.map((s) => (
                <article className="station-card" key={s.id}>
                  <h3>
                    {s.code} · {s.name}
                  </h3>
                  <p>
                    {s.submitted}/{s.expected} submitted · {s.drafts} draft(s)
                  </p>
                </article>
              ))}
            </div>
            {!overview.stations.length && <p>No active assessed stations.</p>}
          </section>
        </>
      )}
    </div>
  );
}
type Criterion = {
  id: string;
  label: string;
  kind: "BINARY" | "RATING";
  maxScore: number;
  weight: number;
  criticalFail: boolean;
  criticalThreshold: number;
};
type Candidate = {
  id: string;
  fullName: string;
  matricNumber: string;
  examinationNumber: string;
  assessmentStatus: string;
};
type Assessment = {
  id: string;
  version: number;
  status: "DRAFT" | "SUBMITTED";
  scores: { criterionId: string; score: number }[];
  comment: string;
  updatedAt: string;
  calculation: {
    percentage: number;
    score?: number;
    maximumScore?: number;
    criticalFail: boolean;
    published: false;
  } | null;
};
type Context = {
  assessment: Assessment | null;
  stationVersion: number;
  checklist: {
    maximum_mark?: number;
    name: string;
    code: string;
    candidate_instructions: string;
    examiner_instructions: string;
    criteria: Criterion[];
  };
  candidate: Candidate;
  allowComments: boolean;
  examStatus: string;
  canEdit: boolean;
  alreadyGraded?: boolean;
};
export function ExaminerMarking({
  examinerId,
  onUnsavedChange,
}: {
  examinerId: string;
  onUnsavedChange: (value: boolean) => void;
}) {
  const [stations, setStations] = useState<
      { id: string; name: string; code: string }[]
    >([]),
    [stationId, setStationId] = useState(""),
    [candidates, setCandidates] = useState<Candidate[]>([]),
    [candidateId, setCandidateId] = useState(""),
    [context, setContext] = useState<Context | null>(null),
    [scores, setScores] = useState<Record<string, string>>({}),
    [comment, setComment] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false),
    [syncBlocked, setSyncBlocked] = useState(false),
    [pending, setPending] = useState<Pending | null>(null),
    [loading, setLoading] = useState(false);
  const autosave = useRef<() => void>(() => {});
  autosave.current = () => {
    if (busy || syncBlocked || !context?.canEdit || !navigator.onLine) return;
    if (pending) {
      void attempt(pending);
      return;
    }
    if (dirty) save(false);
  };
  useEffect(() => {
    const tick = setInterval(() => autosave.current(), 2000);
    return () => clearInterval(tick);
  }, []);
  const formRef = useRef<HTMLFormElement>(null);
  const deviceController = useRef<DeviceController | null>(null);
  useEffect(() => {
    let active = true;
    api("examiner/stations")
      .then((r) => {
        if (active) setStations(r);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    onUnsavedChange(dirty || !!pending);
    const prevent = (e: BeforeUnloadEvent) => {
      if (dirty || pending) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", prevent);
    return () => {
      window.removeEventListener("beforeunload", prevent);
      onUnsavedChange(false);
    };
  }, [dirty, pending, onUnsavedChange]);
  useEffect(() => {
    let active = true;
    setCandidateId("");
    setCandidates([]);
    setContext(null);
    setDirty(false);
    setPending(null);
    setError("");
    setNotice("");
    if (stationId)
      api(`examiner/stations/${stationId}/candidates`)
        .then((r) => {
          if (active) setCandidates(r);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [stationId]);
  function apply(r: Context) {
    setSyncBlocked(false);
    setContext(r);
    setScores(
      Object.fromEntries(
        (r.assessment?.scores ?? []).map((s) => [
          s.criterionId,
          String(s.score),
        ]),
      ),
    );
    setComment(r.assessment?.comment ?? "");
    setDirty(false);
    setPending(null);
  }
  const path = `examiner/stations/${stationId}/candidates/${candidateId}/assessment`;
  useEffect(() => {
    let active = true;
    setContext(null);
    setError("");
    setNotice("");
    if (stationId && candidateId) {
      setLoading(true);
      api(`examiner/stations/${stationId}/candidates/${candidateId}/assessment`)
        .then((r) => {
          if (active) apply(r);
        })
        .catch((e) => {
          if (active) setError(e.message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [stationId, candidateId]);
  function mayLeave() {
    return (
      !(dirty || pending) ||
      window.confirm(
        "Discard unsaved entries and reload from the server? A request whose response was lost may already be saved.",
      )
    );
  }
  async function reload() {
    if (!mayLeave()) return;
    setBusy(true);
    setError("");
    try {
      apply(await api(path));
      setNotice("Saved assessment loaded from the server.");
      setCandidates(await api(`examiner/stations/${stationId}/candidates`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function recoverySnapshot(request: Pending | null = pending): RecoveryDraft {
    if (!context) throw new Error("Load an assessment first.");
    return {
      format: "CAOSCE_DRAFT_V1",
      origin: window.location.origin,
      examinerId,
      stationId,
      candidateId,
      stationVersion: context.stationVersion,
      version: request?.body.version ?? context.assessment?.version ?? 0,
      savedAt: new Date().toISOString(),
      scores,
      comment,
      pending: request,
    };
  }
  async function attempt(request: Pending) {
    setBusy(true);
    setPending(request);
    setError("");
    setNotice("");
    const device =
      deviceController.current?.scope === `${stationId}/${candidateId}`
        ? deviceController.current
        : null;
    try {
      // Make the exact outbox request durable before sending it. Receipt replay
      // remains safe if the server commits and its response is lost.
      if (device) await device.persist(recoverySnapshot(request));
      const r = await api(path + (request.submit ? "/submit" : ""), {
        method: request.submit ? "POST" : "PUT",
        body: JSON.stringify(request.body),
      });
      setContext((current) =>
        current
          ? {
              ...current,
              assessment: r.assessment,
              canEdit: r.assessment.status !== "SUBMITTED",
            }
          : current,
      );
      setDirty(false);
      setPending(null);
      if (device) await device.confirmed();
      setNotice(
        request.submit
          ? "Assessment submitted. It is now read-only."
          : "Draft saved to the server.",
      );
      setCandidates(await api(`examiner/stations/${stationId}/candidates`));
    } catch (e) {
      let storageMessage = "";
      if (e instanceof ApiError && e.status < 500) {
        setPending(null);
        setSyncBlocked(true);
        // A definitive rejection is no longer an uncertain outbox request.
        // Persist its unsent entries before allowing the examiner to leave.
        if (device) {
          try {
            await device.persist(recoverySnapshot(null));
          } catch (storageError) {
            storageMessage = ` Device update failed: ${(storageError as Error).message}`;
          }
        }
      }
      setError((e as Error).message + storageMessage);
    } finally {
      setBusy(false);
    }
  }
  async function restoreRecovery(draft: RecoveryDraft) {
    const latest: Context = await api(path);
    const recovered = validateRecovery(draft, {
      origin: window.location.origin,
      examinerId,
      stationId,
      candidateId,
      stationVersion: latest.stationVersion,
      version: latest.assessment?.version ?? 0,
      canEdit: latest.canEdit,
      allowComments: latest.allowComments,
      criteria: latest.checklist.criteria,
    });
    setSyncBlocked(false);
    setContext(latest);
    setScores(recovered.scores);
    setComment(recovered.comment);
    setPending(recovered.pending);
    setDirty(!recovered.pending);
    setError("");
    setNotice("");
  }
  function save(submit: boolean) {
    if (!context || !context.canEdit || !formRef.current?.reportValidity())
      return;
    const values = context.checklist.criteria
      .filter((c) => scores[c.id] !== undefined && scores[c.id] !== "")
      .map((c) => ({ criterionId: c.id, score: Number(scores[c.id]) }));
    if (submit && values.length !== context.checklist.criteria.length) {
      setError("Score every checklist criterion before submitting.");
      return;
    }
    if (
      submit &&
      !window.confirm(
        `Submit the assessment for ${context.candidate.fullName}? Submitted scores cannot be edited in this release.`,
      )
    )
      return;
    void attempt({
      submit,
      body: {
        version: context.assessment?.version ?? 0,
        stationVersion: context.stationVersion,
        operationId: crypto.randomUUID(),
        scores: values,
        comment: context.allowComments ? comment : "",
      },
    });
  }
  return (
    <section className="station-section">
      <h2>Examiner marking</h2>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      <div className="fields">
        <label>
          Station to mark
          <select
            aria-label="Station to mark"
            value={stationId}
            disabled={busy}
            onChange={(e) => {
              if (mayLeave()) setStationId(e.target.value);
            }}
          >
            <option value="">Select an allocated station</option>
            {stations.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Candidate to assess
          <select
            aria-label="Candidate to assess"
            value={candidateId}
            disabled={busy || !stationId}
            onChange={(e) => {
              if (mayLeave()) {
                setDirty(false);
                setPending(null);
                setCandidateId(e.target.value);
              }
            }}
          >
            <option value="">Select an assigned candidate</option>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullName} · {c.examinationNumber} ·{" "}
                {c.assessmentStatus.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
      </div>
      {loading ? (
        <p role="status">Loading your assessment…</p>
      ) : (
        context && (
          <>
            <h3>Assessment for {context.candidate.fullName}</h3>
            <p>
              {context.candidate.examinationNumber} ·{" "}
              {context.candidate.matricNumber} · Checklist revision{" "}
              {context.stationVersion}
            </p>
            <p>
              Examination: {context.examStatus} · Your assessment:{" "}
              {context.assessment?.status ?? "NOT STARTED"}
            </p>
            {context.alreadyGraded && (
              <p className="notice">
                This student has already been graded at this station by another
                examiner. A second grading is not permitted.
              </p>
            )}
            {!context.canEdit && context.assessment?.status !== "SUBMITTED" && (
              <p className="notice">
                Marking is not open for editing. Ask the administrator to open
                or resume it, then reload the saved assessment.
              </p>
            )}
            <details>
              <summary>Review station instructions</summary>
              <h4>Candidate instructions</h4>
              <p className="instructions">
                {context.checklist.candidate_instructions}
              </p>
              <h4>Examiner instructions</h4>
              <p className="instructions">
                {context.checklist.examiner_instructions}
              </p>
            </details>
            <form
              ref={formRef}
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                save(false);
              }}
            >
              <fieldset
                disabled={!context.canEdit || busy || !!pending}
                className="assessment-fields"
              >
                <legend>Checklist scores</legend>
                <p>
                  Station maximum: {context.checklist.maximum_mark ?? 100}{" "}
                  marks. Checklist weights determine the percentage, then it is
                  converted to this maximum.
                </p>
                {context.checklist.criteria.map((c) => (
                  <label key={c.id}>
                    Score: {c.label}
                    {c.kind === "BINARY" ? (
                      <select
                        aria-label={`Score: ${c.label}`}
                        value={scores[c.id] ?? ""}
                        onChange={(e) => {
                          setScores((v) => ({ ...v, [c.id]: e.target.value }));
                          setDirty(true);
                        }}
                      >
                        <option value="">Not scored</option>
                        <option value="0">0 · Not achieved</option>
                        <option value="1">1 · Achieved</option>
                      </select>
                    ) : (
                      <input
                        type="number"
                        aria-label={`Score: ${c.label}`}
                        min={0}
                        max={c.maxScore}
                        step={1}
                        value={scores[c.id] ?? ""}
                        onChange={(e) => {
                          setScores((v) => ({ ...v, [c.id]: e.target.value }));
                          setDirty(true);
                        }}
                      />
                    )}
                    <span className="muted">
                      Maximum {c.maxScore} · Weight {c.weight}
                      {c.criticalFail
                        ? ` · Critical fail at ${c.criticalThreshold} or below`
                        : ""}
                    </span>
                  </label>
                ))}
                {context.allowComments && (
                  <label>
                    Assessment comments
                    <textarea
                      aria-label="Assessment comments"
                      value={comment}
                      maxLength={2000}
                      rows={3}
                      onChange={(e) => {
                        setComment(e.target.value);
                        setDirty(true);
                      }}
                    />
                  </label>
                )}
              </fieldset>
              <div className="actions">
                {context.assessment?.status !== "SUBMITTED" && (
                  <>
                    <button
                      className="primary"
                      type="submit"
                      disabled={!context.canEdit || busy || !!pending}
                    >
                      Save assessment draft
                    </button>
                    <button
                      type="button"
                      disabled={!context.canEdit || busy || !!pending}
                      onClick={() => save(true)}
                    >
                      Submit assessment
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void reload()}
                >
                  Reload saved assessment
                </button>
                {pending && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void attempt(pending)}
                  >
                    Retry last assessment request
                  </button>
                )}
              </div>
            </form>
            <p role="status" className="muted">
              {pending
                ? "Save not confirmed. Retry when the connection returns."
                : dirty
                  ? "Changes are not yet confirmed by the server. Check device-saving status before leaving."
                  : context.assessment
                    ? `Saved revision ${context.assessment.version} · ${new Date(context.assessment.updatedAt).toLocaleString()}`
                    : "No assessment has been saved yet."}
            </p>
            {pending && (
              <p className="muted">
                Check automatic device-saving status, or download an encrypted
                recovery copy before closing this tab. Retry the original
                request when connected; it may already have reached the server.
              </p>
            )}
            <AutomaticDrafts
              key={`automatic/${stationId}/${candidateId}`}
              draft={recoverySnapshot()}
              dirty={dirty}
              syncBlocked={syncBlocked}
              busy={busy}
              controller={deviceController}
              onRestore={restoreRecovery}
              criteria={context.checklist.criteria}
              onSync={() => {
                if (pending) {
                  if (!pending.submit) void attempt(pending);
                } else if (dirty) save(false);
              }}
            />
            {(context.canEdit || pending) && (
              <RecoveryControls
                key={`${stationId}/${candidateId}`}
                disabled={busy}
                onBusy={setBusy}
                onRestore={restoreRecovery}
                draft={{
                  format: "CAOSCE_DRAFT_V1",
                  origin:
                    typeof window !== "undefined" ? window.location.origin : "",
                  examinerId,
                  stationId,
                  candidateId,
                  stationVersion: context.stationVersion,
                  version:
                    pending?.body.version ?? context.assessment?.version ?? 0,
                  savedAt: new Date().toISOString(),
                  scores,
                  comment,
                  pending,
                }}
              />
            )}
            {context.assessment?.calculation && (
              <p className="notice">
                Submitted station calculation:{" "}
                {context.assessment.calculation.score !== undefined &&
                  `${context.assessment.calculation.score}/${context.assessment.calculation.maximumScore} marks · `}
                {context.assessment.calculation.percentage.toFixed(2)}% ·{" "}
                {context.assessment.calculation.criticalFail
                  ? "Critical fail triggered"
                  : "No critical fail triggered"}{" "}
                · Unpublished assessment
              </p>
            )}
          </>
        )
      )}
    </section>
  );
}
