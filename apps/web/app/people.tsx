"use client";
import { FormEvent, useEffect, useState } from "react";
import { CandidateSelection } from "./candidate-selection";
import { EnrolmentImport } from "./enrolment-import";
import { CandidateImport } from "./candidate-import";
import { api } from "./api";
type Candidate = {
  id: string;
  full_name: string;
  matric_number: string;
  programme_code: string;
  level: string;
  academic_session: string;
  active: boolean;
  version: number;
};
type Examiner = {
  id: string;
  display_name: string;
  username: string;
  active: boolean;
};
type Exam = {
  id: string;
  title: string;
  programme_code: string;
  academic_session: string;
  status: string;
  candidate_capacity: number;
};
type Roster = {
  candidates: (Candidate & { examination_number: string })[];
  examiners: Examiner[];
};
export function People({
  view,
  exams,
}: {
  view: "Candidates" | "Examiners" | "Assignments";
  exams: Exam[];
}) {
  const [candidates, setCandidates] = useState<Candidate[]>([]),
    [examiners, setExaminers] = useState<Examiner[]>([]),
    [selected, setSelected] = useState<Candidate | null>(null),
    [examId, setExamId] = useState(""),
    [roster, setRoster] = useState<Roster | null>(null),
    [query, setQuery] = useState(""),
    [programme, setProgramme] = useState("ALL"),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true);
  const [importBusy, setImportBusy] = useState(false);
  const [selectionLocked, setSelectionLocked] = useState(false);
  const [offset, setOffset] = useState(0),
    [total, setTotal] = useState(0),
    [candidateLoading, setCandidateLoading] = useState(true),
    [status, setStatus] = useState("ALL"),
    [sessionFilter, setSessionFilter] = useState(""),
    [assignmentQuery, setAssignmentQuery] = useState(""),
    [assignmentOffset, setAssignmentOffset] = useState(0),
    [reload, setReload] = useState(0);
  useEffect(() => {
    if (view === "Examiners") {
      setCandidateLoading(false);
      return;
    }
    let active = true;
    setCandidateLoading(true);
    setCandidates([]);
    setTotal(0);
    if (view === "Assignments" && !examId) {
      setTotal(0);
      setCandidateLoading(false);
      return;
    }
    const q = new URLSearchParams({
      search: view === "Candidates" ? query : assignmentQuery,
      offset: String(view === "Candidates" ? offset : assignmentOffset),
    });
    if (view === "Candidates") {
      if (programme !== "ALL") q.set("programme", programme);
      q.set("status", status);
      if (sessionFilter) {
        if (
          !/^\d{4}\/\d{4}$/.test(sessionFilter) ||
          Number(sessionFilter.slice(5)) !==
            Number(sessionFilter.slice(0, 4)) + 1
        ) {
          setCandidateLoading(false);
          setError(
            "Enter a complete academic session such as 2026/2027, or clear the session filter.",
          );
          return;
        }
        q.set("academicSession", sessionFilter);
      }
    } else q.set("eligibleFor", examId);
    setError("");
    const timer = setTimeout(() => {
      api(`candidates/page?${q}`)
        .then((r) => {
          if (active) {
            setCandidates(r.items);
            setTotal(r.total);
            if (r.total > 0 && r.offset >= r.total) {
              if (view === "Candidates")
                setOffset(Math.floor((r.total - 1) / 50) * 50);
              else setAssignmentOffset(Math.floor((r.total - 1) / 50) * 50);
            }
          }
        })
        .catch((e) => {
          if (active) setError(e.message);
        })
        .finally(() => {
          if (active) setCandidateLoading(false);
        });
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    view,
    query,
    programme,
    status,
    sessionFilter,
    offset,
    examId,
    assignmentQuery,
    assignmentOffset,
    reload,
  ]);
  const exam = exams.find((e) => e.id === examId);
  async function load() {
    setReload((n) => n + 1);
    setExaminers(await api("examiners"));
  }

  useEffect(() => {
    let active = true;
    api("examiners")
      .then((e) => {
        if (active) setExaminers(e);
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
  useEffect(() => {
    let active = true;
    setRoster(null);
    setError("");
    if (examId)
      api(`examinations/${examId}/people`)
        .then((r) => {
          if (active) setRoster(r);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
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
      await load();
      if (examId) setRoster(await api(`examinations/${examId}/people`));
      setNotice(message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function saveCandidate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    void run(
      async () => {
        await api(selected ? `candidates/${selected.id}` : "candidates", {
          method: selected ? "PATCH" : "POST",
          body: JSON.stringify({
            ...data,
            ...(selected
              ? { version: selected.version, active: data.active === "on" }
              : {}),
          }),
        });
        setSelected(null);
        form.reset();
      },
      selected ? "Candidate updated." : "Candidate registered.",
    );
  }
  function saveExaminer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    void run(async () => {
      await api("examiners", { method: "POST", body: JSON.stringify(data) });
      form.reset();
    }, "Examiner registered. Share their sign-in details privately.");
  }
  function assign(
    e: FormEvent<HTMLFormElement>,
    type: "candidates" | "examiners",
  ) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    void run(async () => {
      await api(`examinations/${examId}/${type}`, {
        method: "POST",
        body: JSON.stringify(data),
      });
      form.reset();
    }, "Assignment saved.");
  }
  const filtered = candidates;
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
      {loading ? (
        <p role="status">Loading records…</p>
      ) : view === "Candidates" ? (
        <div className="grid">
          <CandidateImport onImported={load} />
          <section>
            <h2>{selected ? "Edit candidate" : "Register candidate"}</h2>
            <form
              key={selected ? `${selected.id}-${selected.version}` : "new"}
              onSubmit={saveCandidate}
            >
              <label>
                Full name
                <input
                  name="fullName"
                  defaultValue={selected?.full_name}
                  minLength={2}
                  maxLength={160}
                  required
                />
              </label>
              <label>
                Matriculation number
                <input
                  name="matricNumber"
                  defaultValue={selected?.matric_number}
                  minLength={2}
                  maxLength={60}
                  required
                />
              </label>
              <div className="fields">
                <label>
                  Programme
                  <select
                    name="programmeCode"
                    defaultValue={selected?.programme_code ?? "NURSING"}
                  >
                    <option value="NURSING">Nursing</option>
                    <option value="MIDWIFERY">Midwifery</option>
                  </select>
                </label>
                <label>
                  Class or level
                  <input
                    name="level"
                    defaultValue={selected?.level}
                    maxLength={50}
                    required
                    placeholder="300"
                  />
                </label>
              </div>
              <label>
                Academic session
                <input
                  name="academicSession"
                  defaultValue={selected?.academic_session}
                  pattern="[0-9]{4}/[0-9]{4}"
                  placeholder="2026/2027"
                  required
                />
              </label>
              {selected && (
                <label className="checkbox">
                  <input
                    type="checkbox"
                    name="active"
                    defaultChecked={selected.active}
                  />
                  Active candidate
                </label>
              )}
              <div className="actions">
                <button
                  className="primary"
                  disabled={busy || importBusy || selectionLocked}
                >
                  {busy
                    ? "Saving…"
                    : selected
                      ? "Save changes"
                      : "Register candidate"}
                </button>
                {selected && (
                  <button
                    type="button"
                    disabled={busy || importBusy || selectionLocked}
                    onClick={() => setSelected(null)}
                  >
                    Cancel editing
                  </button>
                )}
              </div>
            </form>
            <p className="muted">
              Examination numbers are assigned separately for each examination.
              Candidate access codes are managed in Delivery.
            </p>
          </section>
          <section>
            <h2>Candidate register</h2>
            <div className="fields">
              <label>
                Search candidates
                <input
                  type="search"
                  maxLength={100}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setOffset(0);
                  }}
                  placeholder="Name, matriculation number or level"
                />
              </label>
              <label>
                Filter programme
                <select
                  value={programme}
                  onChange={(e) => {
                    setProgramme(e.target.value);
                    setOffset(0);
                  }}
                >
                  <option value="ALL">All programmes</option>
                  <option value="NURSING">Nursing</option>
                  <option value="MIDWIFERY">Midwifery</option>
                </select>
              </label>
            </div>
            <div className="fields">
              <label>
                Candidate status
                <select
                  aria-label="Candidate status"
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setOffset(0);
                  }}
                >
                  <option value="ALL">All statuses</option>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </label>
              <label>
                Filter academic session
                <input
                  aria-label="Filter academic session"
                  placeholder="2026/2027"
                  maxLength={9}
                  value={sessionFilter}
                  onChange={(e) => {
                    setSessionFilter(e.target.value);
                    setOffset(0);
                  }}
                />
              </label>
            </div>
            <p className="muted" role="status">
              {candidateLoading
                ? "Searching candidates..."
                : `${total} matching candidate(s) · Showing ${filtered.length ? offset + 1 : 0}-${offset + filtered.length}`}
            </p>
            <div className="actions">
              <button
                disabled={candidateLoading || busy || offset === 0}
                onClick={() => setOffset(Math.max(0, offset - 50))}
              >
                Previous candidate page
              </button>
              <button
                disabled={candidateLoading || busy || offset + 50 >= total}
                onClick={() => setOffset(offset + 50)}
              >
                Next candidate page
              </button>
            </div>
            <ul className="register">
              {filtered.map((c) => (
                <li key={c.id}>
                  <span className="badge">
                    {c.active ? "ACTIVE" : "INACTIVE"}
                  </span>
                  <h3>{c.full_name}</h3>
                  <p>
                    {c.matric_number} ·{" "}
                    {c.programme_code === "NURSING" ? "Nursing" : "Midwifery"}
                  </p>
                  <p>
                    Level {c.level} · {c.academic_session}
                  </p>
                  <button
                    disabled={busy || importBusy || selectionLocked}
                    onClick={() => {
                      setSelected(c);
                      setError("");
                      setNotice("");
                    }}
                  >
                    Edit {c.full_name}
                  </button>
                </li>
              ))}
            </ul>
            {!candidateLoading && !filtered.length && (
              <p>No matching candidates.</p>
            )}
          </section>
        </div>
      ) : view === "Examiners" ? (
        <div className="grid">
          <section>
            <h2>Register examiner</h2>
            <form onSubmit={saveExaminer}>
              <label>
                Full name
                <input
                  name="displayName"
                  required
                  minLength={2}
                  maxLength={160}
                />
              </label>
              <label>
                Username
                <input
                  name="username"
                  required
                  minLength={3}
                  maxLength={100}
                  autoComplete="off"
                />
              </label>
              <label>
                Initial password
                <input
                  type="password"
                  name="password"
                  minLength={14}
                  maxLength={256}
                  autoComplete="new-password"
                  required
                />
              </label>
              <p className="muted">
                Use at least 14 characters. Give these credentials only to the
                examiner.
              </p>
              <button
                className="primary"
                disabled={busy || importBusy || selectionLocked}
              >
                {busy ? "Saving…" : "Register examiner"}
              </button>
            </form>
          </section>
          <section>
            <h2>Examiner register</h2>
            <label>
              Search examiners
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <ul className="register">
              {examiners
                .filter((e) =>
                  `${e.display_name} ${e.username}`
                    .toLowerCase()
                    .includes(query.toLowerCase()),
                )
                .map((e) => (
                  <li key={e.id}>
                    <span className="badge">
                      {e.active ? "ACTIVE" : "INACTIVE"}
                    </span>
                    <h3>{e.display_name}</h3>
                    <p>Username: {e.username}</p>
                    <button
                      disabled={busy || importBusy || selectionLocked}
                      onClick={() => {
                        if (
                          e.active &&
                          !window.confirm(
                            `Disable ${e.display_name}? They will be signed out immediately.`,
                          )
                        )
                          return;
                        void run(
                          async () => {
                            await api(`examiners/${e.id}`, {
                              method: "PATCH",
                              body: JSON.stringify({ active: !e.active }),
                            });
                          },
                          e.active
                            ? "Examiner disabled and signed out."
                            : "Examiner reactivated.",
                        );
                      }}
                    >
                      {e.active ? "Disable account" : "Reactivate account"}
                    </button>
                  </li>
                ))}
            </ul>
            {!examiners.length && <p>No examiners registered yet.</p>}
          </section>
        </div>
      ) : (
        <>
          <section>
            <h2>Examination assignments</h2>
            <label>
              Choose an examination
              <select
                aria-label="Choose an examination"
                value={examId}
                disabled={busy || importBusy || selectionLocked}
                onChange={(e) => {
                  setExamId(e.target.value);
                  setAssignmentQuery("");
                  setAssignmentOffset(0);
                }}
              >
                <option value="">Select an examination</option>
                {exams.map((e) => (
                  <option value={e.id} key={e.id}>
                    {e.title} · {e.academic_session} · {e.status}
                  </option>
                ))}
              </select>
            </label>
            <p className="muted">
              Assignments are editable in draft examinations. Examiner
              assignments here are for the whole examination; station allocation
              follows in the station module.
            </p>
          </section>
          {exam && (
            <p className="notice">
              Selected examination: {exam.programme_code} ·{" "}
              {exam.academic_session}. Only active candidates with this
              programme and academic session can be added.{" "}
              {exam.status !== "DRAFT" &&
                "Assignments are locked because this examination is no longer a draft."}
            </p>
          )}
          {exam &&
            (!roster ? (
              <p role="status">Loading assignments…</p>
            ) : (
              <>
                {exam.status === "DRAFT" && (
                  <details className="assignment-import">
                    <summary>Import assignments from CSV (optional)</summary>
                    <fieldset disabled={busy || selectionLocked}>
                      <EnrolmentImport
                        key={exam.id}
                        examId={exam.id}
                        title={exam.title}
                        onBusyChange={setImportBusy}
                        onImported={async () => {
                          await load();
                          setRoster(await api(`examinations/${examId}/people`));
                        }}
                      />
                    </fieldset>
                  </details>
                )}
                <div className="grid roster">
                  <section>
                    <h2>
                      Candidates · {roster.candidates.length}/
                      {exam.candidate_capacity}
                    </h2>
                    {exam.status === "DRAFT" && (
                      <>
                        <div>
                          <label>
                            Find candidate to assign
                            <input
                              aria-label="Find candidate to assign"
                              disabled={busy || importBusy || selectionLocked}
                              value={assignmentQuery}
                              maxLength={100}
                              onChange={(e) => {
                                setAssignmentQuery(e.target.value);
                                setAssignmentOffset(0);
                              }}
                              placeholder="Name, matriculation number or level"
                            />
                          </label>
                          <p role="status">
                            {candidateLoading
                              ? "Searching eligible candidates..."
                              : `${total} eligible candidate(s) · Showing ${candidates.length ? assignmentOffset + 1 : 0}-${assignmentOffset + candidates.length}`}
                          </p>
                          <div className="actions">
                            <button
                              type="button"
                              disabled={
                                busy ||
                                candidateLoading ||
                                assignmentOffset === 0
                              }
                              onClick={() =>
                                setAssignmentOffset(
                                  Math.max(0, assignmentOffset - 50),
                                )
                              }
                            >
                              Previous eligible page
                            </button>
                            <button
                              type="button"
                              disabled={
                                busy ||
                                candidateLoading ||
                                assignmentOffset + 50 >= total
                              }
                              onClick={() =>
                                setAssignmentOffset(assignmentOffset + 50)
                              }
                            >
                              Next eligible page
                            </button>
                          </div>
                          <CandidateSelection
                            key={exam.id}
                            examId={exam.id}
                            candidates={candidates}
                            disabled={busy || importBusy || candidateLoading}
                            onLocked={setSelectionLocked}
                            onAssigned={async () => {
                              await load();
                              setRoster(
                                await api(`examinations/${examId}/people`),
                              );
                            }}
                          />
                          {!candidateLoading && !total && (
                            <p className="notice">
                              No matching candidates available. Clear the search
                              or register active {exam.programme_code}{" "}
                              candidates for {exam.academic_session}. Candidates
                              already in the roster are excluded.
                            </p>
                          )}
                          <details>
                            <summary>Add one candidate instead</summary>
                            <form onSubmit={(e) => assign(e, "candidates")}>
                              <label>
                                Candidate
                                <select
                                  name="candidateId"
                                  aria-label="Candidate"
                                  disabled={
                                    busy ||
                                    candidateLoading ||
                                    importBusy ||
                                    selectionLocked
                                  }
                                  key={`${examId}-${assignmentQuery}-${assignmentOffset}-${reload}`}
                                  required
                                >
                                  <option value="">
                                    Select a matching candidate
                                  </option>
                                  {candidates
                                    .filter(
                                      (c) =>
                                        c.active &&
                                        c.programme_code ===
                                          exam.programme_code &&
                                        c.academic_session ===
                                          exam.academic_session &&
                                        !roster.candidates.some(
                                          (a) => a.id === c.id,
                                        ),
                                    )
                                    .map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.full_name} · {c.matric_number}
                                      </option>
                                    ))}
                                </select>
                              </label>
                              <label>
                                Examination number
                                <input
                                  name="examinationNumber"
                                  required
                                  minLength={2}
                                  maxLength={60}
                                />
                              </label>
                              <button
                                className="primary"
                                disabled={
                                  busy ||
                                  candidateLoading ||
                                  importBusy ||
                                  selectionLocked
                                }
                              >
                                Assign candidate
                              </button>
                            </form>
                          </details>
                        </div>
                      </>
                    )}
                    <ul className="register">
                      {roster.candidates.map((c) => (
                        <li key={c.id}>
                          <h3>{c.full_name}</h3>
                          <p>
                            {c.examination_number} · {c.matric_number}
                            {!c.active ? " · Inactive" : ""}
                          </p>
                          {exam.status === "DRAFT" && (
                            <button
                              disabled={busy || importBusy || selectionLocked}
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Remove ${c.full_name} from this draft examination?`,
                                  )
                                )
                                  void run(async () => {
                                    await api(
                                      `examinations/${examId}/candidates/${c.id}`,
                                      { method: "DELETE" },
                                    );
                                  }, "Candidate assignment removed.");
                              }}
                            >
                              Remove assignment
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                    {!roster.candidates.length && (
                      <p>No candidates assigned.</p>
                    )}
                  </section>
                  <section>
                    <h2>Examiners · {roster.examiners.length}</h2>
                    {exam.status === "DRAFT" && (
                      <form onSubmit={(e) => assign(e, "examiners")}>
                        <label>
                          Examiner
                          <select
                            name="examinerId"
                            aria-label="Examiner"
                            required
                            disabled={busy || importBusy || selectionLocked}
                          >
                            <option value="">Select an examiner</option>
                            {examiners
                              .filter(
                                (e) =>
                                  e.active &&
                                  !roster.examiners.some((a) => a.id === e.id),
                              )
                              .map((e) => (
                                <option value={e.id} key={e.id}>
                                  {e.display_name}
                                </option>
                              ))}
                          </select>
                        </label>
                        <button
                          className="primary"
                          disabled={busy || importBusy || selectionLocked}
                        >
                          Assign examiner
                        </button>
                      </form>
                    )}
                    <ul className="register">
                      {roster.examiners.map((e) => (
                        <li key={e.id}>
                          <h3>{e.display_name}</h3>
                          <p>
                            {e.username}
                            {!e.active ? " · Inactive" : ""}
                          </p>
                          {exam.status === "DRAFT" && (
                            <button
                              disabled={busy || importBusy || selectionLocked}
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Remove ${e.display_name} from this draft examination?`,
                                  )
                                )
                                  void run(async () => {
                                    await api(
                                      `examinations/${examId}/examiners/${e.id}`,
                                      { method: "DELETE" },
                                    );
                                  }, "Examiner assignment removed.");
                              }}
                            >
                              Remove assignment
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                    {!roster.examiners.length && <p>No examiners assigned.</p>}
                  </section>
                </div>
              </>
            ))}
        </>
      )}
    </div>
  );
}
