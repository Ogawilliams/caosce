"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import { AuthFrame, StaffLogin } from "./auth-ui";
import { NavigationIcon } from "./navigation-icon";
import { api } from "./api";
import { QuestionBank } from "./question-bank";
import { People } from "./people";
import { Stations, AssignedStations } from "./stations";
import { MarkingControls, ExaminerMarking } from "./marking";
import { Results } from "./results";
import { QuestionReviews } from "./question-reviews";
import { CandidateDelivery } from "./delivery";
type User = { id: string; display_name: string; role: string };
type Exam = {
  id: string;
  title: string;
  programme_code: string;
  academic_session: string;
  marking_mode: string;
  status: string;
  candidate_capacity: number;
};
export default function Home() {
  const [view, setView] = useState<
    | "Examinations"
    | "Candidates"
    | "Examiners"
    | "Assignments"
    | "Stations"
    | "Marking"
    | "Results"
    | "Question bank"
    | "Question review"
    | "Delivery"
  >("Examinations");
  const navigation = useRef<HTMLElement>(null);
  const [stationExamId, setStationExamId] = useState("");
  const [hasUnsavedAssessment, setHasUnsavedAssessment] = useState(false);
  const [user, setUser] = useState<User | null>(null),
    [exams, setExams] = useState<Exam[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [notice, setNotice] = useState("");
  useEffect(() => {
    const revealCurrent = () => {
      const nav = navigation.current;
      const active = nav?.querySelector<HTMLButtonElement>(
        '[aria-current="page"]',
      );
      if (nav && active && nav.scrollWidth > nav.clientWidth) {
        nav.scrollLeft = Math.max(
          0,
          active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2,
        );
      }
    };
    revealCurrent();
    window.addEventListener("resize", revealCurrent);
    return () => window.removeEventListener("resize", revealCurrent);
  }, [view, user?.role]);
  async function load() {
    const u = await api("auth/me");
    setUser(u);
    if (["SUPER_ADMIN", "EXAM_ADMIN"].includes(u.role))
      setExams(await api("examinations"));
    else if (u.role === "EXAMINER")
      setExams(await api("examiner/examinations"));
  }
  useEffect(() => {
    load()
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      await api("auth/login", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(data)),
      });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await api("examinations", {
        method: "POST",
        body: JSON.stringify({
          ...data,
          candidateCapacity: Number(data.candidateCapacity),
        }),
      });
      await load();
      form.reset();
      setStationExamId(created.id);
      setView("Stations");
      setNotice(
        "Examination created. Create its six stations, then configure their marking.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!loading && !user)
    return (
      <AuthFrame>
        <StaffLogin onSubmit={login} busy={busy} error={error} />
      </AuthFrame>
    );
  return (
    <div className="shell">
      <aside>
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            C
          </span>
          <span>CAOSCE</span>
        </div>
        <p>NURSING & MIDWIFERY</p>
        {user && ["SUPER_ADMIN", "EXAM_ADMIN"].includes(user.role) && (
          <nav aria-label="Main" ref={navigation}>
            {(
              [
                "Examinations",
                "Candidates",
                "Examiners",
                "Assignments",
                "Stations",
                "Marking",
                "Delivery",
                "Question bank",
                "Question review",
                "Results",
              ] as const
            ).map((item) => (
              <button
                type="button"
                key={item}
                aria-current={view === item ? "page" : undefined}
                onClick={() => {
                  if (
                    hasUnsavedAssessment &&
                    item !== view &&
                    !window.confirm(
                      "Leave entries that are not confirmed by the server?",
                    )
                  )
                    return;
                  setView(item);
                  setError("");
                  setNotice("");
                }}
              >
                <NavigationIcon name={item} />
                {item}
              </button>
            ))}
          </nav>
        )}
        <small>
          Local network deployment
          <br />
          Paired station browsers · 0.26.0
        </small>
      </aside>
      <main id="main-content" tabIndex={-1}>
        <header>
          <div>
            <p className="eyebrow">ACADEMIC OPERATIONS</p>
            <h1>
              {user
                ? user.role === "EXAMINER"
                  ? "Assigned examinations"
                  : view
                : "Welcome to CAOSCE"}
            </h1>
          </div>
          {user && (
            <button
              onClick={async () => {
                if (
                  hasUnsavedAssessment &&
                  !window.confirm(
                    "Some entries are not confirmed by the server. Check that device saving or a recovery download completed before signing out. Sign out?",
                  )
                )
                  return;
                try {
                  await api("auth/logout", { method: "POST" });
                  setUser(null);
                  setExams([]);
                  setView("Examinations");
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              Sign out
            </button>
          )}
        </header>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {loading ? (
          <p role="status">Loading your workspace…</p>
        ) : !user ? (
          <StaffLogin onSubmit={login} busy={busy} error={error} />
        ) : (
          <>
            <p className="muted workspace-identity">
              {user.display_name} · {user.role.replaceAll("_", " ")}
            </p>
            {!["SUPER_ADMIN", "EXAM_ADMIN"].includes(user.role) ? (
              <section>
                <h2>Your assigned examinations</h2>
                {exams.length ? (
                  <ul className="register">
                    {exams.map((e) => (
                      <li key={e.id}>
                        <span className="badge">{e.status}</span>
                        <h3>{e.title}</h3>
                        <p>
                          {e.programme_code} · {e.academic_session}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No examinations assigned yet.</p>
                )}
                <AssignedStations />
                <ExaminerMarking
                  examinerId={user.id}
                  onUnsavedChange={setHasUnsavedAssessment}
                />
              </section>
            ) : view === "Question bank" ? (
              <QuestionBank onDirty={setHasUnsavedAssessment} />
            ) : view === "Results" ? (
              <Results exams={exams} />
            ) : view === "Question review" ? (
              <QuestionReviews
                exams={exams}
                onUnsavedChange={setHasUnsavedAssessment}
              />
            ) : view === "Delivery" ? (
              <CandidateDelivery exams={exams} />
            ) : view === "Marking" ? (
              <MarkingControls exams={exams} onChanged={load} />
            ) : view === "Stations" ? (
              <Stations
                key={stationExamId}
                exams={exams}
                initialExamId={stationExamId}
              />
            ) : view !== "Examinations" ? (
              <People key={view} view={view} exams={exams} />
            ) : (
              <>
                <div className="stats">
                  <section>
                    <p>Examination drafts</p>
                    <strong>{exams.length}</strong>
                  </section>
                  <section>
                    <p>Programmes supported</p>
                    <strong>2</strong>
                  </section>
                  <section>
                    <p>Current release</p>
                    <strong>Candidate delivery</strong>
                  </section>
                </div>
                <div className="grid">
                  <section>
                    <h2>Create an examination</h2>
                    <p className="muted">
                      Save a draft, configure stations and assignments, then
                      open marking and admit candidates in Delivery.
                    </p>
                    <form onSubmit={create}>
                      <label>
                        Examination title
                        <input
                          name="title"
                          required
                          minLength={3}
                          maxLength={160}
                          placeholder="Nursing clinical competency examination"
                        />
                      </label>
                      <div className="fields">
                        <label>
                          Programme
                          <select name="programmeCode">
                            <option value="NURSING">Nursing</option>
                            <option value="MIDWIFERY">Midwifery</option>
                          </select>
                        </label>
                        <label>
                          Academic session
                          <input
                            name="academicSession"
                            required
                            pattern="[0-9]{4}/[0-9]{4}"
                            placeholder="2026/2027"
                          />
                        </label>
                        <label>
                          Marking mode
                          <select name="markingMode">
                            <option value="SINGLE">
                              Examiner pool - one grading per student per
                              station
                            </option>
                          </select>
                        </label>
                        <label>
                          Planned candidate capacity
                          <input
                            name="candidateCapacity"
                            type="number"
                            min="1"
                            max="5000"
                            defaultValue="100"
                            required
                          />
                        </label>
                        <label>
                          Device policy
                          <select name="devicePolicy">
                            <option value="MANAGED_ONLY">
                              School-managed devices
                            </option>
                            <option value="INVIGILATOR_APPROVED">
                              Invigilator-approved devices
                            </option>
                          </select>
                        </label>
                        <label>
                          Station navigation
                          <select name="navigationPolicy">
                            <option value="SEQUENTIAL">Sequential</option>
                          </select>
                        </label>
                      </div>
                      <button className="primary" disabled={busy}>
                        {busy ? "Saving…" : "Save examination draft"}
                      </button>
                    </form>
                  </section>
                  <section>
                    <h2>Examination register</h2>
                    {exams.length === 0 ? (
                      <p>No examinations yet. Create your first draft.</p>
                    ) : (
                      <ul className="register">
                        {exams.map((exam) => (
                          <li key={exam.id}>
                            <span
                              className={`badge ${exam.status === "DRAFT" ? "badge-draft" : exam.status === "ACTIVE" ? "badge-active" : exam.status === "ARCHIVED" ? "badge-archived" : ""}`}
                            >
                              {exam.status}
                            </span>
                            <h3>{exam.title}</h3>
                            <p>
                              {exam.programme_code === "NURSING"
                                ? "Nursing"
                                : "Midwifery"}{" "}
                              · {exam.academic_session}
                            </p>
                            <small>
                              Examiner pool · Capacity{" "}
                              {exam.candidate_capacity}
                            </small>
                            <button
                              onClick={() => {
                                setStationExamId(exam.id);
                                setView("Stations");
                              }}
                            >
                              Set up stations for {exam.title}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
