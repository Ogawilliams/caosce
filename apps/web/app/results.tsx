"use client";
import { FormEvent, useEffect, useState } from "react";
import { api } from "./api";
type CandidateResult = {
  candidate: {
    id: string;
    fullName: string;
    examinationNumber: string;
    active: boolean;
    matricNumber: string | null;
  };
  totalPercentage: number | null;
  remark: string;
  attemptPhase: string;
  marksComplete: boolean;
  criticalReview: boolean;
  moderationRequired: boolean;
  missingProcedureSubmissions: number;
  missingQuestionScores: number;
  questionTotal: {
    earned: number | null;
    scoredMaximum: number;
    expectedMaximum: number | null;
    scored: number;
    expected: number;
    complete: boolean;
  };
  procedures: {
    id: string;
    code: string;
    name: string;
    weight: number;
    expected: number;
    drafts: number;
    missing: number;
    submitted: {
      id: string;
      examinerName: string;
      stationVersion: number;
      percentage: number;
      score?: number;
      maximumScore?: number;
      criticalFail: boolean;
    }[];
  }[];
  questions: {
    id: string;
    code: string;
    name: string;
    score: number | null;
    maximum: number | null;
    state: string;
    outcome: string | null;
  }[];
};
type SheetSettings = {
  institutionName: string;
  address: string;
  headerText: string;
  primaryColor: string;
  logoData: string | null;
  passMark: number;
};
type Overview = {
  settingsVersion: number;
  reportSettings: SheetSettings | null;
  statistics: {
    totalCandidates: number;
    submitted: number;
    submittedPercentage: number;
    passed: number;
    failed: number;
    graded: number;
    passPercentage: number;
    failPercentage: number;
    pending: number;
    passMark: number;
  };
  examination: { title: string; status: string; markingMode: string };
  generatedAt: string;
  summary: {
    candidates: number;
    marksComplete: number;
    missingProcedureSubmissions: number;
    missingQuestionScores: number;
    criticalReview: number;
  };
  candidates: CandidateResult[];
};
type ExamOption = { id: string; title: string; status?: string };
function ResultIcon({
  kind = "info",
}: {
  kind?: "info" | "refresh" | "download" | "empty" | "chevron";
}) {
  const paths = {
    info: "M12 16v-4m0-4h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z",
    refresh:
      "M20 7v5h-5M4 17v-5h5M6.1 7a7 7 0 0 1 11.6-2L20 8M4 16l2.3 3A7 7 0 0 0 18 17",
    download: "M12 3v12m-5-5 5 5 5-5M5 16v5h14v-5",
    empty: "M8 3h8l4 4v14H4V3h4m8 0v5h4M8 13h8m-8 4h5",
    chevron: "m9 5 7 7-7 7",
  };
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[kind]} />
    </svg>
  );
}
export function Results({ exams }: { exams: ExamOption[] }) {
  const [id, setId] = useState("");
  return (
    <div className="results-dashboard">
      <ResultDetails key={id} id={id} exams={exams} onSelect={setId} />
    </div>
  );
}
function ResultDetails({
  id,
  exams,
  onSelect,
}: {
  id: string;
  exams: ExamOption[];
  onSelect: (id: string) => void;
}) {
  const [data, setData] = useState<Overview | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [refresh, setRefresh] = useState(0),
    [filter, setFilter] = useState(""),
    [exporting, setExporting] = useState(false),
    [reportNotice, setReportNotice] = useState("");
  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    api(`examinations/${id}/results-overview`)
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) {
          setData(null);
          setError(e.message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, refresh]);
  async function download(format: "SUMMARY" | "STATIONS" | "PDF") {
    setExporting(true);
    setError("");
    setReportNotice("");
    let url: string | undefined;
    try {
      const response = await fetch(
        `/api/examinations/${id}/${format === "PDF" ? "result-sheet-pdf" : "results-report"}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ format }),
          cache: "no-store",
        },
      );
      if (!response.ok) {
        const failure = await response
          .json()
          .catch(() => ({ message: "Report download failed." }));
        throw new Error(failure.message);
      }
      const blob = await response.blob();
      url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download =
        format === "PDF"
          ? `caosce-result-sheet-${id}.pdf`
          : `caosce-working-${format.toLowerCase()}-${id}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setReportNotice(
        "Working report downloaded for the full examination roster. It is not an approved final result.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      if (url) {
        const released = url;
        setTimeout(() => URL.revokeObjectURL(released), 10000);
      }
      setExporting(false);
    }
  }
  const rows =
    data?.candidates.filter((c) =>
      `${c.candidate.fullName} ${c.candidate.examinationNumber}`
        .toLowerCase()
        .includes(filter.toLowerCase()),
    ) ?? [];
  return (
    <>
      <section className="results-control-bar" aria-label="Results controls">
        <div className="results-exam-control">
          <label htmlFor="results-exam">Exam:</label>
          <select
            id="results-exam"
            aria-label="Examination for results"
            value={id}
            onChange={(e) => onSelect(e.target.value)}
          >
            <option value="">Choose an examination</option>
            {exams.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title}
              </option>
            ))}
          </select>
          {id && (
            <span
              className={`results-status ${(data?.examination.status ?? exams.find((e) => e.id === id)?.status) === "DRAFT" ? "is-draft" : ""}`}
            >
              {(
                data?.examination.status ??
                exams.find((e) => e.id === id)?.status ??
                "Loading"
              ).replaceAll("_", " ")}{" "}
              status
            </span>
          )}
        </div>
        <div className="results-downloads">
          <button
            aria-label="Refresh results"
            disabled={!id || loading || exporting}
            onClick={() => setRefresh((n) => n + 1)}
          >
            <ResultIcon kind="refresh" />
            Refresh
          </button>
          <button
            aria-label="Download full summary (CSV)"
            disabled={loading || exporting || !data}
            onClick={() => download("SUMMARY")}
          >
            <ResultIcon kind="download" />
            Summary (CSV)
          </button>
          <button
            aria-label="Download station marks (CSV)"
            disabled={loading || exporting || !data}
            onClick={() => download("STATIONS")}
          >
            <ResultIcon kind="download" />
            Marks (CSV)
          </button>
          <button
            aria-label="Download result sheet (PDF)"
            disabled={loading || exporting || !data?.reportSettings}
            onClick={() => download("PDF")}
          >
            <ResultIcon kind="download" />
            Sheet (PDF)
          </button>
        </div>
      </section>
      <div className="results-info-banner">
        <ResultIcon />
        <p>
          Results use each station's configured weight and the selected pass
          mark. Incomplete results stay pending. These working results have not
          been approved or published.
        </p>
      </div>
      {!id && (
        <div className="results-empty results-selection">
          <ResultIcon kind="empty" />
          <h2>Choose an examination</h2>
          <p>Select an examination above to view its results and reports.</p>
        </div>
      )}
      {reportNotice && <p role="status">{reportNotice}</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">Loading saved marks...</p>
      ) : (
        data && (
          <>
            {data.statistics.submitted === 0 ? (
              <div className="results-empty" role="status">
                <span className="results-empty-icon">
                  <ResultIcon kind="empty" />
                </span>
                <h2>No Results Submitted Yet</h2>
                <p>
                  Submitted results will appear here when candidates complete
                  their examinations.
                </p>
              </div>
            ) : (
              <div className="result-statistics" aria-label="Result statistics">
                <section className="result-stat result-stat-blue">
                  <h3>Total Submitted</h3>
                  <strong>{data.statistics.submitted}</strong>
                  <p>
                    {data.statistics.submittedPercentage}% of{" "}
                    {data.statistics.totalCandidates} candidates
                  </p>
                </section>
                <section className="result-stat result-stat-green">
                  <h3>Pass</h3>
                  <strong>{data.statistics.passed}</strong>
                  <p>{data.statistics.passPercentage}% of graded results</p>
                </section>
                <section className="result-stat result-stat-red">
                  <h3>Fail</h3>
                  <strong>{data.statistics.failed}</strong>
                  <p>{data.statistics.failPercentage}% of graded results</p>
                </section>
              </div>
            )}
            <section
              className="results-summary-card"
              aria-label="Result summary and settings"
            >
              <dl className="results-summary-grid">
                {[
                  ["Pass Mark", `${data.statistics.passMark}%`],
                  ["Pending", data.statistics.pending],
                  [
                    "Missing Procedure",
                    data.summary.missingProcedureSubmissions,
                  ],
                  [
                    "Missing Question Scores",
                    data.summary.missingQuestionScores,
                  ],
                  ["Critical Flags", data.summary.criticalReview],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}:</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <SheetConfiguration
                key={data.settingsVersion}
                id={id}
                version={data.settingsVersion}
                settings={data.reportSettings}
                onSaved={() => setRefresh((n) => n + 1)}
              />
            </section>
            <section
              className="results-candidates-card"
              aria-label="Candidate result details"
            >
              <div className="results-candidates-heading">
                <h2>Candidate results</h2>
                <span>Working results</span>
              </div>
              <p className="muted">
                Downloads include every enrolled candidate, regardless of the
                name search. Reports are working copies, not published results.
              </p>
              <p>
                Examination status: {data.examination.status} - Examiner pool -
                one grading per student per station
              </p>
              <p>
                {data.summary.marksComplete} of {data.summary.candidates}{" "}
                candidate(s) have all required marks and completed station
                delivery.
              </p>
              <p className="muted">
                Snapshot refreshed:{" "}
                {new Date(data.generatedAt).toLocaleString()}
              </p>
              <label>
                Find candidate in results
                <input
                  aria-label="Find candidate in results"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Name or examination number"
                />
              </label>
              {!data.candidates.length && (
                <p>No candidates are enrolled in this examination.</p>
              )}
              {!rows.length && data.candidates.length > 0 && (
                <p>No matching candidates.</p>
              )}
              {rows.map((c) => (
                <article className="station-card" key={c.candidate.id}>
                  <h3>
                    {c.candidate.examinationNumber} - {c.candidate.fullName}
                  </h3>
                  <p>
                    {c.totalPercentage === null
                      ? c.remark
                      : `${c.totalPercentage.toFixed(2)}% - ${c.remark}`}
                  </p>
                  <p>
                    Candidate delivery: {c.attemptPhase.replaceAll("_", " ")}
                    {!c.candidate.active ? " - Candidate record inactive" : ""}
                  </p>
                  {c.criticalReview && (
                    <p className="notice">
                      Critical checklist flag: review the submitted Procedure
                      assessment. This does not publish a fail decision.
                    </p>
                  )}
                  {c.moderationRequired && (
                    <p className="notice">
                      Historical duplicate Procedure submissions require review
                      and are not combined.
                    </p>
                  )}
                  <h4>Automatic Question total</h4>
                  {c.questionTotal.expected === 0 ? (
                    <p>No Question stations.</p>
                  ) : (
                    <>
                      <p>
                        {c.questionTotal.earned === null
                          ? "No automatic marks recorded"
                          : `${c.questionTotal.earned} marks earned from ${c.questionTotal.scoredMaximum} scored marks available`}
                      </p>
                      <p>
                        {c.questionTotal.scored} of {c.questionTotal.expected}{" "}
                        Question station(s) scored. Full Question maximum:{" "}
                        {c.questionTotal.expectedMaximum ??
                          "Unavailable for legacy ungraded questions"}
                        .
                      </p>
                      {!c.questionTotal.complete && (
                        <p>
                          Question total is incomplete. Awaiting answers or
                          scores are excluded from earned marks.
                        </p>
                      )}
                    </>
                  )}
                  <details>
                    <summary>
                      View station marks for {c.candidate.examinationNumber}
                    </summary>
                    <h4>Procedure checklist marks</h4>
                    {!c.procedures.length && <p>No Procedure stations.</p>}
                    {c.procedures.map((s) => (
                      <section key={s.id}>
                        <h4>
                          {s.code} - {s.name}
                        </h4>
                        <p>
                          {s.submitted.length} of {s.expected} examiner
                          submission(s); {s.missing} missing; {s.drafts}{" "}
                          draft(s). Station weight: {s.weight} (not yet
                          aggregated).
                        </p>
                        {s.submitted.map((a) => (
                          <p key={a.id}>
                            {a.examinerName}:{" "}
                            {a.score !== undefined && a.maximumScore
                              ? `${a.score}/${a.maximumScore} · `
                              : ""}
                            {a.percentage.toFixed(2)}%
                            {a.criticalFail ? " - Critical checklist flag" : ""}{" "}
                            - Checklist revision {a.stationVersion}
                          </p>
                        ))}
                      </section>
                    ))}
                    <h4>Question marks</h4>
                    {c.questions.map((q) => (
                      <p key={q.id}>
                        {q.code} - {q.name}:{" "}
                        {q.score === null
                          ? "Awaiting automatic score"
                          : `${q.score} / ${q.maximum}`}{" "}
                        - {q.state.replaceAll("_", " ")}
                        {q.outcome ? ` (${q.outcome})` : ""}
                      </p>
                    ))}
                  </details>
                </article>
              ))}
            </section>
          </>
        )
      )}
    </>
  );
}

function SheetConfiguration({
  id,
  version,
  settings,
  onSaved,
}: {
  id: string;
  version: number;
  settings: SheetSettings | null;
  onSaved: () => void;
}) {
  const [logo, setLogo] = useState<string | null>(settings?.logoData ?? null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const data = Object.fromEntries(new FormData(e.currentTarget));
    try {
      await api(`examinations/${id}/result-sheet-settings`, {
        method: "PATCH",
        body: JSON.stringify({
          version,
          institutionName: data.institutionName,
          address: data.address,
          headerText: data.headerText,
          primaryColor: data.primaryColor,
          logoData: logo,
          passMark: Number(data.passMark),
        }),
      });
      setNotice("Result sheet settings saved.");
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="sheet-settings">
      <summary>
        <ResultIcon kind="chevron" />
        <span>Institution branding and result sheet settings</span>
      </summary>
      <p>
        Save your institution branding to enable the PDF. Saved rule changes
        recalculate working results without changing station marks.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <form onSubmit={save}>
        <fieldset disabled={busy}>
          <legend>Result sheet configuration</legend>
          <label>
            Institution name
            <input
              aria-label="Institution name"
              name="institutionName"
              required
              minLength={2}
              maxLength={160}
              defaultValue={settings?.institutionName ?? ""}
            />
          </label>
          <label>
            Institution address
            <input
              name="address"
              maxLength={240}
              defaultValue={settings?.address ?? ""}
            />
          </label>
          <label>
            Branding subtitle
            <input
              name="headerText"
              maxLength={160}
              defaultValue={settings?.headerText ?? ""}
            />
          </label>
          <label>
            Brand colour
            <input
              aria-label="Brand colour"
              name="primaryColor"
              type="color"
              defaultValue={settings?.primaryColor ?? "#103d48"}
            />
          </label>
          <label>
            Institution logo (PNG, up to 16 KB)
            <input
              type="file"
              accept="image/png"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 16384) {
                  setError("Choose a PNG logo up to 16 KB.");
                  return;
                }
                const reader = new FileReader();
                reader.onload = () => {
                  setLogo(String(reader.result));
                  setError("");
                };
                reader.readAsDataURL(file);
              }}
            />
          </label>
          {logo && (
            <button type="button" onClick={() => setLogo(null)}>
              Remove logo
            </button>
          )}
          <div className="fields">
            <label>
              Pass mark (%)
              <input
                aria-label="Pass mark (%)"
                name="passMark"
                type="number"
                min={0}
                max={100}
                required
                defaultValue={settings?.passMark ?? 50}
              />
            </label>
          </div>
          <p>
            Each station counts according to its configured result weight. A
            total is calculated only after all required station marks are
            submitted.
          </p>
          <button type="submit">Save result sheet settings</button>
        </fieldset>
      </form>
    </details>
  );
}
