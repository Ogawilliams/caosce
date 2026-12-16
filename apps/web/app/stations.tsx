"use client";
import { FormEvent, useEffect, useState } from "react";
import { StationCreate } from "./station-create";
import { BankStationCopy } from "./question-bank";
import {
  AdditionalQuestionsEditor,
  AdditionalQuestionsPreview,
  type AdditionalQuestion,
} from "./question-set-editor";
import { api } from "./api";
type Criterion = {
  id?: string;
  label: string;
  kind: "BINARY" | "RATING";
  maxScore: number;
  weight: number;
  criticalFail: boolean;
  criticalThreshold: number;
};
type Station = {
  id: string;
  code: string;
  name: string;
  station_type: "ASSESSED" | "QUESTION" | "REST";
  position: number;
  duration_seconds: number;
  candidate_instructions: string;
  examiner_instructions: string;
  competencies: string;
  weight: number;
  result_weight: number;
  maximum_mark: number;
  active: boolean;
  version: number;
  criteria: Criterion[];
  mcq?: {
    options: { id: string; label: string }[];
    correctOptionId: string;
    maximumScore: number;
    additionalQuestions?: AdditionalQuestion[];
  } | null;
  examiners: { id: string; displayName: string; active: boolean }[];
};
type Exam = {
  id: string;
  title: string;
  status: string;
  marking_mode: string;
  programme_code: string;
};
type Readiness = {
  configurationComplete: boolean;
  blockers: string[];
  stationCount: number;
  totalDurationSeconds: number;
  deliveryAvailable: false;
};
type Preview = {
  score: number;
  maximumScore: number;
  percentage: number;
  criticalFail: boolean;
  stationVersion: number;
  official: false;
};
const blank = (): Criterion => ({
  label: "",
  kind: "BINARY",
  maxScore: 1,
  weight: 1,
  criticalFail: false,
  criticalThreshold: 0,
});
function input(s: Station) {
  return {
    code: s.code,
    name: s.name,
    stationType: s.station_type,
    position: s.position,
    durationSeconds: s.duration_seconds,
    candidateInstructions: s.candidate_instructions,
    examinerInstructions: s.examiner_instructions,
    competencies: s.competencies,
    weight: s.weight,
    criteria: s.criteria,
    mcq: s.mcq ?? null,
    resultWeight: s.result_weight,
    maximumMark: s.maximum_mark,
    version: s.version,
    active: s.active,
  };
}
function Checklist({ station }: { station: Station }) {
  return (
    <>
      <p className="muted">
        {station.competencies || "No competency description provided."}
      </p>
      <h4>Candidate instructions</h4>
      <p className="instructions">
        {station.candidate_instructions || "No instructions provided."}
      </p>
      <h4>Examiner instructions</h4>
      <p className="instructions">
        {station.examiner_instructions || "No instructions provided."}
      </p>
      {station.mcq && (
        <section>
          <h4>Multiple-choice answer key (staff only)</h4>
          <ul>
            {station.mcq.options.map((o) => (
              <li key={o.id}>
                {o.id}. {o.label}
              </li>
            ))}
          </ul>
          <p>
            Correct answer: {station.mcq.correctOptionId} - Marks available:{" "}
            {station.mcq.maximumScore}
          </p>
          <AdditionalQuestionsPreview
            questions={station.mcq.additionalQuestions}
          />
        </section>
      )}
      {station.station_type === "ASSESSED" && (
        <ol className="checklist">
          {station.criteria.map((c, i) => (
            <li key={c.id ?? i}>
              <strong>{c.label}</strong>
              <p>
                {c.kind === "BINARY" ? "Binary" : "Rating scale"} · Maximum{" "}
                {c.maxScore} · Weight {c.weight}
                {c.criticalFail
                  ? ` · Critical fail at ${c.criticalThreshold} or below`
                  : ""}
              </p>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
export function AssignedStations() {
  const [stations, setStations] = useState<Station[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    api("examiner/stations")
      .then((s) => {
        if (active) setStations(s);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="station-section">
      <h2>Your assigned stations</h2>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">Loading stations…</p>
      ) : stations.length ? (
        <div className="station-cards">
          {stations.map((s) => (
            <article key={s.id} className="station-card">
              <p className="eyebrow">
                {s.code} · {s.duration_seconds} seconds · Revision {s.version}
              </p>
              <h3>{s.name}</h3>
              <Checklist station={s} />
            </article>
          ))}
        </div>
      ) : (
        <p>
          No station allocations yet. Your administrator can allocate you to a
          station after assigning you to the examination.
        </p>
      )}
      <p className="muted">
        Station instructions and checklists are available for preparation. Use
        Examiner marking below when the administrator opens marking.
      </p>
    </section>
  );
}
export function Stations({
  exams,
  initialExamId = "",
}: {
  exams: Exam[];
  initialExamId?: string;
}) {
  const [setupView, setSetupView] = useState<"create" | "configuration">(
    "create",
  );
  const [examId, setExamId] = useState(initialExamId),
    [stations, setStations] = useState<Station[]>([]),
    [examiners, setExaminers] = useState<
      { id: string; display_name: string; active: boolean }[]
    >([]),
    [registeredExaminers, setRegisteredExaminers] = useState<
      { id: string; display_name: string; active: boolean }[]
    >([]),
    [readiness, setReadiness] = useState<Readiness | null>(null),
    [selected, setSelected] = useState<Station | null>(null),
    [stationType, setStationType] = useState<"ASSESSED" | "QUESTION" | "REST">(
      "ASSESSED",
    ),
    [criteria, setCriteria] = useState<Criterion[]>([blank()]),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(false),
    [previewStation, setPreviewStation] = useState<Station | null>(null),
    [preview, setPreview] = useState<Preview | null>(null),
    [revisions, setRevisions] = useState<
      { version: number; created_at: string; document: Station }[]
    >([]),
    [revisionStation, setRevisionStation] = useState("");
  const [questionSet, setQuestionSet] = useState<AdditionalQuestion[]>([]);
  const [firstQuestionMarks, setFirstQuestionMarks] = useState(1);
  const exam = exams.find((e) => e.id === examId);
  const editable = exam?.status === "DRAFT";
  async function fetchAll(id: string) {
    return Promise.all([
      api(`examinations/${id}/stations`),
      api(`examinations/${id}/people`),
      api(`examinations/${id}/station-readiness`),
      api("examiners"),
    ]);
  }
  function apply([s, p, r, registered]: [
    Station[],
    { examiners: { id: string; display_name: string; active: boolean }[] },
    Readiness,
    { id: string; display_name: string; active: boolean }[],
  ]) {
    setStations(s);
    setExaminers(p.examiners);
    setReadiness(r);
    setRegisteredExaminers(registered);
  }
  useEffect(() => {
    let active = true;
    setSelected(null);
    setSetupView("create");
    setCriteria([blank()]);
    setStationType("ASSESSED");
    setPreviewStation(null);
    setPreview(null);
    setRevisions([]);
    setError("");
    setNotice("");
    setStations([]);
    setReadiness(null);
    if (examId) {
      setLoading(true);
      fetchAll(examId)
        .then((v) => {
          if (active) apply(v);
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
  }, [examId]);
  async function run(action: () => Promise<void>, message: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      apply(await fetchAll(examId));
      setNotice(message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function edit(s: Station) {
    setSetupView("configuration");
    setSelected(s);
    setQuestionSet(s.mcq?.additionalQuestions ?? []);
    setFirstQuestionMarks(s.mcq?.maximumScore ?? 1);
    setStationType(s.station_type);
    setCriteria(
      s.criteria.length ? s.criteria.map((c) => ({ ...c })) : [blank()],
    );
    setError("");
    setNotice("");
  }
  useEffect(() => {
    if (!selected) {
      const next =
        Math.max(
          0,
          ...stations.filter((s) => s.active).map((s) => s.position),
        ) + 1;
      setStationType(next % 2 ? "ASSESSED" : "QUESTION");
    }
  }, [stations, selected]);
  function reset() {
    setSelected(null);
    setStationType("ASSESSED");
    setCriteria([blank()]);
  }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    void run(
      async () => {
        await api(
          selected
            ? `stations/${selected.id}`
            : `examinations/${examId}/stations`,
          {
            method: selected ? "PATCH" : "POST",
            body: JSON.stringify({
              code: data.code,
              name: data.name,
              stationType,
              position: Number(data.position),
              durationSeconds: Number(data.durationSeconds),
              candidateInstructions: data.candidateInstructions,
              examinerInstructions:
                data.examinerInstructions ??
                selected?.examiner_instructions ??
                "",
              competencies: data.competencies ?? "",
              maximumMark:
                stationType === "ASSESSED"
                  ? Number(data.maximumMark)
                  : undefined,
              weight: stationType === "ASSESSED" ? Number(data.weight) : 0,
              criteria: stationType === "ASSESSED" && selected ? criteria : [],
              resultWeight:
                stationType === "ASSESSED"
                  ? Number(data.weight)
                  : Number(data.resultWeight ?? selected?.result_weight ?? 1),
              mcq:
                stationType === "QUESTION"
                  ? {
                      options: ["A", "B", "C", "D"].map((id) => ({
                        id,
                        label: String(data[`option${id}`]),
                      })),
                      correctOptionId: data.correctOptionId,
                      maximumScore: Number(data.maximumScore),
                      additionalQuestions: JSON.parse(
                        String(data.additionalQuestions ?? "[]"),
                      ),
                    }
                  : null,
              ...(selected
                ? { version: selected.version, active: selected.active }
                : {}),
            }),
          },
        );
        reset();
        form.reset();
        setPreviewStation(null);
        setPreview(null);
        setRevisions([]);
      },
      selected
        ? "Station and checklist updated. A new revision has been saved."
        : "Station created. Open Station configuration to add checklist items and examiners.",
    );
  }
  function change(index: number, values: Partial<Criterion>) {
    setCriteria((rows) =>
      rows.map((c, i) => (i === index ? { ...c, ...values } : c)),
    );
  }
  async function score(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!previewStation) return;
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    setPreview(null);
    try {
      setPreview(
        await api(`stations/${previewStation.id}/score-preview`, {
          method: "POST",
          body: JSON.stringify({
            version: previewStation.version,
            scores: previewStation.criteria.map((c) => ({
              criterionId: c.id,
              score: Number(form.get(c.id!)),
            })),
          }),
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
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
        <h2>Station setup</h2>
        <p className="notice">
          1. Choose the examination → 2. Create station basics → 3. Configure
          questions or checklists and marks
        </p>
        <label>
          Choose an examination for stations
          <select
            aria-label="Choose an examination for stations"
            value={examId}
            disabled={busy}
            onChange={(e) => setExamId(e.target.value)}
          >
            <option value="">Select an examination</option>
            {exams.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title} · Examiner pool · {e.status}
              </option>
            ))}
          </select>
        </label>
        <p className="muted">
          Exactly 6 stations: Procedure at 1, 3, 5; Question at 2, 4, 6. Each
          lasts 600 seconds. Configuration changes are allowed only in
          examination drafts.
        </p>
      </section>
      {loading ? (
        <p role="status">Loading stations…</p>
      ) : (
        exam && (
          <>
            <section className="station-section">
              <h2>
                {setupView === "create"
                  ? "Step 2: Create stations"
                  : "Step 3: Station configuration"}
              </h2>
              <div className="actions">
                <button
                  aria-pressed={setupView === "create"}
                  onClick={() => {
                    reset();
                    setSetupView("create");
                  }}
                >
                  Create station
                </button>
                <button
                  aria-pressed={setupView === "configuration"}
                  onClick={() => {
                    reset();
                    setSetupView("configuration");
                  }}
                >
                  Station configuration
                </button>
              </div>
              {setupView === "configuration" &&
                editable &&
                selected?.station_type !== "QUESTION" && (
                  <section
                    className="station-section"
                    aria-label="Prepare examiners for station assignment"
                  >
                    <details open={!selected}>
                      <summary>Examiner setup for Procedure stations</summary>
                      <h3>1. Add examiners to this examination</h3>
                      <p>
                        Choose a registered examiner here, then use the
                        Procedure station cards below to assign them to a
                        station. Several examiners can serve one Procedure
                        station; a candidate receives only one final grade
                        there.
                      </p>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const form = e.currentTarget;
                          const examinerId = new FormData(form).get(
                            "examinerId",
                          );
                          void run(async () => {
                            await api(`examinations/${examId}/examiners`, {
                              method: "POST",
                              body: JSON.stringify({ examinerId }),
                            });
                            form.reset();
                          }, "Examiner added to examination. Now assign them to a Procedure station below.");
                        }}
                      >
                        <label>
                          Registered examiner
                          <select
                            aria-label="Registered examiner for examination"
                            name="examinerId"
                            required
                            disabled={busy}
                          >
                            <option value="">
                              Select a registered examiner
                            </option>
                            {registeredExaminers
                              .filter(
                                (e) =>
                                  e.active &&
                                  !examiners.some((a) => a.id === e.id),
                              )
                              .map((e) => (
                                <option key={e.id} value={e.id}>
                                  {e.display_name}
                                </option>
                              ))}
                          </select>
                        </label>
                        <button
                          disabled={
                            busy ||
                            !registeredExaminers.some(
                              (e) =>
                                e.active &&
                                !examiners.some((a) => a.id === e.id),
                            )
                          }
                        >
                          Add examiner to examination
                        </button>
                      </form>
                      {!registeredExaminers.some((e) => e.active) && (
                        <p className="notice">
                          Register an active examiner in Examiners first.
                        </p>
                      )}
                      {registeredExaminers.some((e) => e.active) &&
                        !registeredExaminers.some(
                          (e) =>
                            e.active && !examiners.some((a) => a.id === e.id),
                        ) && (
                          <p className="muted">
                            All registered active examiners are already added to
                            this examination. Assign them to Procedure stations
                            below.
                          </p>
                        )}
                      <h3>2. Assign examiners to Procedure stations</h3>
                      {!examiners.some((e) => e.active) && (
                        <p className="notice">
                          No active examiner is assigned to this examination
                          yet. Add one above to populate the station selectors.
                        </p>
                      )}
                    </details>
                  </section>
                )}
              <p>
                {setupView === "create"
                  ? "Create the station first. Checklist items and examiner assignments are added separately in Station configuration."
                  : "Choose Configure beside a saved station to edit its checklist. Assign examiners in the station cards below."}
              </p>
            </section>
            {editable && setupView === "configuration" && !selected && (
              <details className="station-section">
                <summary>
                  Optional: create a configured Question station from the bank
                </summary>
                <BankStationCopy
                  key={exam.id}
                  examId={exam.id}
                  programme={exam.programme_code}
                  position={
                    [2, 4, 6].find(
                      (p) =>
                        !stations.some((s) => s.active && s.position === p),
                    ) ?? 2
                  }
                  copy={async (body) => {
                    await api(
                      `examinations/${exam.id}/stations/from-question-bank`,
                      { method: "POST", body: JSON.stringify(body) },
                    );
                    await run(async () => {}, "Question copied from bank.");
                  }}
                />
              </details>
            )}
            <div className="grid roster">
              {editable && setupView === "create" && (
                <StationCreate
                  examId={examId}
                  stations={stations}
                  onCreated={async (station, configure) => {
                    apply(await fetchAll(examId));
                    reset();
                    setNotice(
                      `Station ${station.code} created. Configure its ${station.station_type === "QUESTION" ? "questions and marks" : "checklist, maximum mark and examiners"} next.`,
                    );
                    if (configure) edit(station);
                  }}
                />
              )}
              {editable && setupView === "configuration" && selected && (
                <section>
                  <h2>
                    {selected
                      ? `Configure station ${selected.code}`
                      : "Create station"}
                  </h2>
                  <form
                    key={
                      selected
                        ? `${selected.id}-${selected.version}`
                        : `new-${examId}-${stations.length}`
                    }
                    onSubmit={save}
                  >
                    <div className="fields">
                      <label>
                        Station code
                        <input
                          name="code"
                          defaultValue={selected?.code}
                          maxLength={30}
                          required
                          placeholder="NUR-01"
                        />
                      </label>
                      <label>
                        Sequence number
                        <input
                          name="position"
                          readOnly
                          type="number"
                          min={1}
                          max={6}
                          required
                          defaultValue={
                            selected?.position ??
                            Math.max(
                              0,
                              ...stations
                                .filter((s) => s.active)
                                .map((s) => s.position),
                            ) + 1
                          }
                        />
                      </label>
                    </div>
                    <label>
                      Station name
                      <input
                        name="name"
                        defaultValue={selected?.name}
                        required
                        minLength={2}
                        maxLength={160}
                      />
                    </label>
                    <div className="fields">
                      <label>
                        Station type
                        <select
                          aria-label="Station type"
                          disabled
                          value={stationType}
                          onChange={(e) =>
                            setStationType(
                              e.target.value as
                                | "ASSESSED"
                                | "QUESTION"
                                | "REST",
                            )
                          }
                        >
                          <option value="ASSESSED">Procedure station</option>
                          <option value="QUESTION">Question station</option>
                          {selected?.station_type === "REST" && (
                            <option value="REST">Legacy rest break</option>
                          )}
                        </select>
                      </label>
                      <label>
                        Duration in seconds
                        <input
                          type="number"
                          name="durationSeconds"
                          required
                          min={600}
                          max={600}
                          value={600}
                          readOnly
                        />
                      </label>
                    </div>
                    <label>
                      Competencies
                      <textarea
                        name="competencies"
                        defaultValue={selected?.competencies}
                        maxLength={2000}
                        rows={2}
                      />
                    </label>
                    <label>
                      {stationType === "QUESTION"
                        ? "Question prompt and instructions"
                        : "Candidate instructions"}
                      <textarea
                        name="candidateInstructions"
                        required={stationType === "QUESTION"}
                        defaultValue={selected?.candidate_instructions}
                        maxLength={10000}
                        rows={3}
                      />
                    </label>
                    {stationType === "ASSESSED" && (
                      <label>
                        Examiner instructions
                        <textarea
                          name="examinerInstructions"
                          defaultValue={selected?.examiner_instructions}
                          maxLength={10000}
                          rows={3}
                        />
                      </label>
                    )}
                    {stationType === "ASSESSED" ? (
                      <>
                        <label>
                          Maximum mark for this station
                          <input
                            aria-label="Procedure station maximum mark"
                            name="maximumMark"
                            type="number"
                            required
                            min={1}
                            max={1000}
                            defaultValue={selected?.maximum_mark ?? 100}
                          />
                        </label>
                        <p className="muted">
                          The weighted checklist percentage is converted to
                          marks out of this maximum. This is separate from the
                          station's weight in the overall result.
                        </p>
                        <label>
                          Station weight (relative)
                          <input
                            name="weight"
                            type="number"
                            min={1}
                            max={10000}
                            required
                            defaultValue={selected?.weight || 1}
                          />
                        </label>
                        {selected && (
                          <>
                            <h3>Assessment checklist</h3>
                            <p className="muted">
                              Binary criteria score 0 or 1. Rating criteria
                              score whole numbers up to their maximum. Relative
                              weights determine each criterion's contribution.
                            </p>
                            {criteria.map((c, i) => (
                              <fieldset className="criterion-editor" key={i}>
                                <legend>Criterion {i + 1}</legend>
                                <label>
                                  Criterion {i + 1} description
                                  <input
                                    value={c.label}
                                    onChange={(e) =>
                                      change(i, { label: e.target.value })
                                    }
                                    required
                                    minLength={2}
                                    maxLength={500}
                                  />
                                </label>
                                <div className="fields">
                                  <label>
                                    Criterion {i + 1} scoring type
                                    <select
                                      aria-label={`Criterion ${i + 1} scoring type`}
                                      value={c.kind}
                                      onChange={(e) =>
                                        change(i, {
                                          kind: e.target.value as
                                            | "BINARY"
                                            | "RATING",
                                          ...(e.target.value === "BINARY"
                                            ? {
                                                maxScore: 1,
                                                criticalThreshold: 0,
                                              }
                                            : {}),
                                        })
                                      }
                                    >
                                      <option value="BINARY">
                                        Binary (0 or 1)
                                      </option>
                                      <option value="RATING">
                                        Rating scale
                                      </option>
                                    </select>
                                  </label>
                                  <label>
                                    Criterion {i + 1} maximum score
                                    <input
                                      type="number"
                                      min={1}
                                      max={1000}
                                      required
                                      value={c.maxScore}
                                      disabled={c.kind === "BINARY"}
                                      onChange={(e) =>
                                        change(i, {
                                          maxScore: Number(e.target.value),
                                        })
                                      }
                                    />
                                  </label>
                                  <label>
                                    Criterion {i + 1} weight
                                    <input
                                      type="number"
                                      min={1}
                                      max={10000}
                                      required
                                      value={c.weight}
                                      onChange={(e) =>
                                        change(i, {
                                          weight: Number(e.target.value),
                                        })
                                      }
                                    />
                                  </label>
                                </div>
                                <label className="checkbox">
                                  <input
                                    type="checkbox"
                                    checked={c.criticalFail}
                                    onChange={(e) =>
                                      change(i, {
                                        criticalFail: e.target.checked,
                                        criticalThreshold: 0,
                                      })
                                    }
                                  />
                                  Criterion {i + 1} is a critical-fail criterion
                                </label>
                                {c.criticalFail && (
                                  <label>
                                    Criterion {i + 1} critical-fail threshold
                                    <input
                                      type="number"
                                      min={0}
                                      max={c.maxScore - 1}
                                      required
                                      value={c.criticalThreshold}
                                      onChange={(e) =>
                                        change(i, {
                                          criticalThreshold: Number(
                                            e.target.value,
                                          ),
                                        })
                                      }
                                    />
                                    <span className="muted">
                                      A score at or below this threshold
                                      triggers a critical fail.
                                    </span>
                                  </label>
                                )}
                                <button
                                  type="button"
                                  disabled={busy || criteria.length === 1}
                                  onClick={() =>
                                    setCriteria((rows) =>
                                      rows.filter((_, index) => index !== i),
                                    )
                                  }
                                >
                                  Remove criterion {i + 1}
                                </button>
                              </fieldset>
                            ))}
                            <button
                              type="button"
                              disabled={busy || criteria.length >= 100}
                              onClick={() =>
                                setCriteria((rows) => [...rows, blank()])
                              }
                            >
                              Add criterion
                            </button>
                          </>
                        )}
                      </>
                    ) : stationType === "QUESTION" ? (
                      <fieldset>
                        <legend>Automatic multiple-choice marking</legend>
                        <label>
                          Question station weight
                          <input
                            aria-label="Question station weight"
                            name="resultWeight"
                            type="number"
                            min={1}
                            max={10000}
                            required
                            defaultValue={selected?.result_weight ?? 1}
                          />
                        </label>
                        <p>
                          Enter four distinct choices and select the correct
                          answer. The software awards the available marks for
                          the correct choice, or zero for an incorrect or
                          unanswered question. The key stays private.
                        </p>
                        {["A", "B", "C", "D"].map((id) => (
                          <label key={id}>
                            Choice {id}
                            <input
                              aria-label={`Choice ${id}`}
                              name={`option${id}`}
                              required
                              maxLength={500}
                              defaultValue={
                                selected?.mcq?.options.find((o) => o.id === id)
                                  ?.label ?? ""
                              }
                            />
                          </label>
                        ))}
                        <label>
                          Correct answer
                          <select
                            aria-label="Correct answer"
                            name="correctOptionId"
                            required
                            defaultValue={selected?.mcq?.correctOptionId ?? "A"}
                          >
                            {["A", "B", "C", "D"].map((id) => (
                              <option key={id} value={id}>
                                {id}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Marks available
                          <input
                            aria-label="Marks available"
                            name="maximumScore"
                            type="number"
                            min={1}
                            max={1000}
                            required
                            value={firstQuestionMarks}
                            onChange={(e) =>
                              setFirstQuestionMarks(Number(e.target.value))
                            }
                          />
                        </label>
                        <AdditionalQuestionsEditor
                          key={`${selected?.id ?? "new"}-${selected?.version ?? 0}`}
                          initial={selected?.mcq?.additionalQuestions}
                          onQuestionsChange={setQuestionSet}
                        />
                        <p className="notice">
                          Station maximum mark:{" "}
                          <strong>
                            {firstQuestionMarks +
                              questionSet.reduce(
                                (n, q) => n + q.maximumScore,
                                0,
                              )}
                          </strong>
                          . Calculated from all question marks; the whole
                          station still lasts 10 minutes.
                        </p>
                      </fieldset>
                    ) : (
                      <p>
                        Legacy rest breaks have no checklist, examiner
                        allocations or scoring weight.
                      </p>
                    )}
                    <div className="actions">
                      <button className="primary" disabled={busy}>
                        {busy
                          ? "Saving…"
                          : selected
                            ? "Save station changes"
                            : "Save station"}
                      </button>
                      {selected && (
                        <button type="button" disabled={busy} onClick={reset}>
                          Cancel station editing
                        </button>
                      )}
                    </div>
                  </form>
                </section>
              )}
              <section>
                <h2>Station register</h2>
                {!stations.length && (
                  <p>No stations yet. Create the first station to begin.</p>
                )}
                <div className="station-cards">
                  {stations.map((s) => (
                    <article className="station-card" key={s.id}>
                      <span
                        className={`badge ${!s.active ? "badge-archived" : s.station_type === "QUESTION" ? "badge-question" : ""}`}
                      >
                        {s.active
                          ? s.station_type === "REST"
                            ? "REST"
                            : s.station_type === "QUESTION"
                              ? "QUESTION"
                              : "PROCEDURE"
                          : "ARCHIVED"}
                      </span>
                      <p className="eyebrow">
                        {s.code} · Sequence {s.position} · Revision {s.version}
                      </p>
                      <h3>{s.name}</h3>
                      <p>
                        10 minutes · Maximum mark:{" "}
                        {s.station_type === "QUESTION" && !s.mcq
                          ? "Not configured"
                          : (s.maximum_mark ?? 100)}{" "}
                        · Result weight {s.result_weight ?? s.weight}
                      </p>
                      <details>
                        <summary>View instructions and checklist</summary>
                        <Checklist station={s} />
                      </details>
                      <div className="actions">
                        {editable && (
                          <>
                            <button disabled={busy} onClick={() => edit(s)}>
                              Configure {s.code}
                            </button>
                            <button
                              disabled={busy}
                              onClick={() => {
                                if (
                                  !window.confirm(
                                    `${s.active ? "Archive" : "Reactivate"} station ${s.code}? ${s.active ? "Examiner allocations will be revoked." : ""}`,
                                  )
                                )
                                  return;
                                void run(
                                  async () => {
                                    await api(`stations/${s.id}`, {
                                      method: "PATCH",
                                      body: JSON.stringify({
                                        ...input(s),
                                        active: !s.active,
                                      }),
                                    });
                                    if (selected?.id === s.id) reset();
                                    setRevisions([]);
                                  },
                                  s.active
                                    ? "Station archived and allocations revoked."
                                    : "Station reactivated. Allocate its examiners again.",
                                );
                              }}
                            >
                              {s.active ? "Archive" : "Reactivate"} {s.code}
                            </button>
                          </>
                        )}
                        <button
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              setRevisions(
                                await api(`stations/${s.id}/revisions`),
                              );
                              setRevisionStation(s.code);
                            }, "Revision history loaded.")
                          }
                        >
                          History {s.code}
                        </button>
                        {s.station_type === "ASSESSED" && (
                          <button
                            disabled={busy}
                            onClick={() => {
                              setPreviewStation(s);
                              setPreview(null);
                              setNotice("");
                            }}
                          >
                            Preview scoring {s.code}
                          </button>
                        )}
                      </div>
                      {s.active &&
                        s.station_type === "ASSESSED" &&
                        setupView === "configuration" && (
                          <>
                            <h4>
                              Examiner pool: {s.examiners.length} allocated (up
                              to 25)
                            </h4>
                            <ul className="allocation-list">
                              {s.examiners.map((e) => (
                                <li key={e.id}>
                                  {e.displayName}
                                  {!e.active ? " · Account inactive" : ""}
                                  {editable && (
                                    <button
                                      disabled={busy}
                                      onClick={() => {
                                        if (
                                          window.confirm(
                                            `Remove ${e.displayName} from ${s.code}?`,
                                          )
                                        )
                                          void run(async () => {
                                            await api(
                                              `stations/${s.id}/examiners/${e.id}`,
                                              { method: "DELETE" },
                                            );
                                          }, "Station allocation removed.");
                                      }}
                                    >
                                      Remove {e.displayName}
                                    </button>
                                  )}
                                </li>
                              ))}
                            </ul>
                            {editable && (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  const form = e.currentTarget;
                                  const examinerId = new FormData(form).get(
                                    "examinerId",
                                  );
                                  void run(async () => {
                                    await api(`stations/${s.id}/examiners`, {
                                      method: "POST",
                                      body: JSON.stringify({ examinerId }),
                                    });
                                    form.reset();
                                  }, "Examiner allocated to station.");
                                }}
                              >
                                <label>
                                  Examiner for {s.code}
                                  <select
                                    name="examinerId"
                                    aria-label={`Examiner for ${s.code}`}
                                    required
                                  >
                                    <option value="">
                                      Select assigned examiner
                                    </option>
                                    {examiners
                                      .filter(
                                        (e) =>
                                          e.active &&
                                          !s.examiners.some(
                                            (a) => a.id === e.id,
                                          ),
                                      )
                                      .map((e) => (
                                        <option key={e.id} value={e.id}>
                                          {e.display_name}
                                        </option>
                                      ))}
                                  </select>
                                </label>
                                <button
                                  disabled={
                                    busy ||
                                    s.examiners.length >= 25 ||
                                    !examiners.some(
                                      (e) =>
                                        e.active &&
                                        !s.examiners.some((a) => a.id === e.id),
                                    )
                                  }
                                >
                                  Allocate examiner to {s.code}
                                </button>
                              </form>
                            )}
                          </>
                        )}
                    </article>
                  ))}
                </div>
              </section>
            </div>
            {readiness && (
              <section className="station-section">
                <h2>Configuration check</h2>
                <p>
                  {readiness.stationCount} active station(s) ·{" "}
                  {readiness.totalDurationSeconds} seconds in sequence
                </p>
                {readiness.configurationComplete ? (
                  <p className="notice">
                    Station, examiner and candidate configuration checks passed.
                  </p>
                ) : (
                  <ul>
                    {readiness.blockers.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                )}
                <p className="muted">
                  This checks setup only. Use Marking to open examiner marking.
                  Use Delivery for candidate admission, paired station browsers
                  and coordinated six-station team starts. Candidate deadlines
                  remain fixed.
                </p>
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {}, "Configuration refreshed.")
                  }
                >
                  Refresh configuration check
                </button>
              </section>
            )}
            {revisions.length > 0 && (
              <section className="station-section">
                <h2>Revision history · {revisionStation}</h2>
                <p className="muted">
                  Saved configurations are retained. Viewing history does not
                  restore or overwrite the current station.
                </p>
                {revisions.map((r) => (
                  <details key={r.version}>
                    <summary>
                      Revision {r.version} · {r.document.name} ·{" "}
                      {r.document.active ? "Active" : "Archived"}
                    </summary>
                    <Checklist station={r.document} />
                  </details>
                ))}
              </section>
            )}
            {previewStation && (
              <section className="station-section">
                <h2>Scoring preview · {previewStation.code}</h2>
                <p className="muted">
                  Illustrative calculation against saved revision{" "}
                  {previewStation.version}. No candidate score is saved or
                  published. A critical fail is shown separately from the
                  calculated percentage.
                </p>
                <form
                  key={`${previewStation.id}-${previewStation.version}`}
                  onSubmit={score}
                >
                  {previewStation.criteria.map((c) => (
                    <label key={c.id}>
                      Preview score: {c.label}
                      <input
                        name={c.id}
                        type="number"
                        required
                        min={0}
                        max={c.maxScore}
                        step={1}
                        defaultValue={0}
                      />
                    </label>
                  ))}
                  <div className="actions">
                    <button className="primary" disabled={busy}>
                      Calculate preview
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewStation(null);
                        setPreview(null);
                      }}
                    >
                      Close preview
                    </button>
                  </div>
                </form>
                {preview && (
                  <p role="status" className="notice">
                    Preview: {preview.score}/{preview.maximumScore} marks ·{" "}
                    {preview.percentage.toFixed(2)}% ·{" "}
                    {preview.criticalFail
                      ? "Critical fail triggered"
                      : "No critical fail triggered"}{" "}
                    · Not an official result
                  </p>
                )}
              </section>
            )}
          </>
        )
      )}
    </div>
  );
}
