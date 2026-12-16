"use client";
import { FormEvent, useEffect, useState } from "react";
import {
  AdditionalQuestionsEditor,
  AdditionalQuestionsPreview,
  type AdditionalQuestion,
} from "./question-set-editor";
import { api } from "./api";
type Document = {
  code: string;
  title: string;
  programmeCode: string;
  competency: string;
  prompt: string;
  mcq: {
    options: { id: string; label: string }[];
    correctOptionId: string;
    maximumScore: number;
    additionalQuestions?: AdditionalQuestion[];
  };
};
export type BankQuestion = {
  id: string;
  code: string;
  programme_code: string;
  version: number;
  active: boolean;
  document: Document;
};
export function QuestionBank({
  onDirty,
}: {
  onDirty: (dirty: boolean) => void;
}) {
  const [dirty, setDirty] = useState(false);
  const [formEpoch, setFormEpoch] = useState(0);
  useEffect(() => {
    onDirty(dirty);
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      onDirty(false);
    };
  }, [dirty, onDirty]);
  const [items, setItems] = useState<BankQuestion[]>([]),
    [selected, setSelected] = useState<BankQuestion | null>(null),
    [search, setSearch] = useState(""),
    [programme, setProgramme] = useState(""),
    [status, setStatus] = useState("ACTIVE"),
    [offset, setOffset] = useState(0),
    [total, setTotal] = useState(0),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [history, setHistory] = useState<
      { version: number; document: Document & { active: boolean } }[]
    >([]);
  async function load() {
    const q = new URLSearchParams({ search, status, offset: String(offset) });
    if (programme) q.set("programme", programme);
    const r = await api(`question-bank?${q}`);
    setItems(r.items);
    setTotal(r.total);
  }
  useEffect(() => {
    let live = true;
    const q = new URLSearchParams({ search, status, offset: String(offset) });
    if (programme) q.set("programme", programme);
    api(`question-bank?${q}`)
      .then((r) => {
        if (live) {
          setItems(r.items);
          setTotal(r.total);
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [search, programme, status, offset]);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const v = {
        code: String(f.get("code")),
        title: String(f.get("title")),
        programmeCode: String(f.get("programmeCode")),
        competency: String(f.get("competency")),
        prompt: String(f.get("prompt")),
        mcq: {
          options: ["A", "B", "C", "D"].map((id) => ({
            id,
            label: String(f.get(id)),
          })),
          correctOptionId: String(f.get("correctOptionId")),
          maximumScore: Number(f.get("maximumScore")),
          additionalQuestions: JSON.parse(
            String(f.get("additionalQuestions") ?? "[]"),
          ),
        },
      };
      await api(selected ? `question-bank/${selected.id}` : "question-bank", {
        method: selected ? "PATCH" : "POST",
        body: JSON.stringify(
          selected
            ? { ...v, version: selected.version, active: selected.active }
            : v,
        ),
      });
      setSelected(null);
      setDirty(false);
      setHistory([]);
      form.reset();
      setFormEpoch((v) => v + 1);
      await load();
      setMessage(
        "Bank question saved. Existing examination copies are unchanged.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function toggle(q: BankQuestion) {
    if (dirty && !window.confirm("Discard the unsaved bank question edits?"))
      return;
    if (
      !window.confirm(
        `${q.active ? "Archive" : "Reactivate"} ${q.code}? Existing examination copies are unchanged.`,
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await api(`question-bank/${q.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...q.document,
          version: q.version,
          active: !q.active,
        }),
      });
      setSelected(null);
      setHistory([]);
      await load();
      setDirty(false);
      setMessage("Question status saved.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const d = selected?.document;
  return (
    <div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
      <p>
        Save reusable multiple-choice questions for Nursing and Midwifery.
        Answer keys and history are visible to administrators only. Copy
        questions into draft examinations from Stations; each copy keeps its own
        answer key.
      </p>
      <div className="grid roster">
        <section>
          <h2>
            {selected
              ? `Edit bank question ${selected.code}`
              : "Create bank question"}
          </h2>
          <form
            key={
              selected
                ? `${selected.id}-${selected.version}`
                : `new-${formEpoch}`
            }
            onSubmit={save}
            onChange={() => setDirty(true)}
          >
            <fieldset disabled={busy}>
              <div className="fields">
                {[
                  ["code", "Bank question code", 30],
                  ["title", "Bank question title", 160],
                  ["competency", "Bank competency", 2000],
                ].map(([name, label, max]) => (
                  <label key={name}>
                    {label}
                    <input
                      name={String(name)}
                      aria-label={String(label)}
                      maxLength={Number(max)}
                      required={name !== "competency"}
                      defaultValue={
                        d?.[name as "code" | "title" | "competency"] ?? ""
                      }
                    />
                  </label>
                ))}
                <label>
                  Bank programme
                  <select
                    name="programmeCode"
                    aria-label="Bank programme"
                    defaultValue={d?.programmeCode ?? "NURSING"}
                  >
                    <option value="NURSING">Nursing</option>
                    <option value="MIDWIFERY">Midwifery</option>
                  </select>
                </label>
              </div>
              <label>
                Bank question prompt
                <textarea
                  name="prompt"
                  aria-label="Bank question prompt"
                  required
                  minLength={2}
                  maxLength={10000}
                  defaultValue={d?.prompt ?? ""}
                />
              </label>
              {["A", "B", "C", "D"].map((id) => (
                <label key={id}>
                  Bank choice {id}
                  <input
                    name={id}
                    aria-label={`Bank choice ${id}`}
                    required
                    maxLength={500}
                    defaultValue={
                      d?.mcq.options.find((o) => o.id === id)?.label ?? ""
                    }
                  />
                </label>
              ))}
              <label>
                Bank correct answer
                <select
                  name="correctOptionId"
                  aria-label="Bank correct answer"
                  defaultValue={d?.mcq.correctOptionId ?? "A"}
                >
                  {["A", "B", "C", "D"].map((id) => (
                    <option key={id}>{id}</option>
                  ))}
                </select>
              </label>
              <label>
                Bank marks available
                <input
                  name="maximumScore"
                  type="number"
                  min={1}
                  max={1000}
                  required
                  defaultValue={d?.mcq.maximumScore ?? 1}
                />
              </label>
              <AdditionalQuestionsEditor
                key={`${selected?.id ?? "new"}-${selected?.version ?? 0}`}
                initial={d?.mcq.additionalQuestions}
                onDirty={() => setDirty(true)}
              />
              <button type="submit">
                {busy ? "Saving..." : "Save bank question"}
              </button>
              {selected && (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      dirty &&
                      !window.confirm(
                        "Discard the unsaved bank question edits?",
                      )
                    )
                      return;
                    setDirty(false);
                    setSelected(null);
                    setHistory([]);
                  }}
                >
                  Cancel bank edit
                </button>
              )}
            </fieldset>
          </form>
        </section>
        <section>
          <h2>Saved questions</h2>
          <label>
            Search bank
            <input
              aria-label="Search bank"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setOffset(0);
              }}
              maxLength={100}
            />
          </label>
          <label>
            Filter bank programme
            <select
              aria-label="Filter bank programme"
              value={programme}
              onChange={(e) => {
                setProgramme(e.target.value);
                setOffset(0);
              }}
            >
              <option value="">All programmes</option>
              <option value="NURSING">Nursing</option>
              <option value="MIDWIFERY">Midwifery</option>
            </select>
          </label>
          <label>
            Filter bank status
            <select
              aria-label="Filter bank status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setOffset(0);
              }}
            >
              <option value="ACTIVE">Active</option>
              <option value="ARCHIVED">Archived</option>
              <option value="ALL">All</option>
            </select>
          </label>
          <p>{total} saved question(s)</p>
          {items.map((q) => (
            <article key={q.id}>
              <h3>
                {q.code}: {q.document.title}
              </h3>
              <p>
                {q.programme_code} · Version {q.version} ·{" "}
                {q.active ? "Active" : "Archived"}
              </p>
              <details>
                <summary>View question and answer key</summary>
                <p className="instructions">{q.document.prompt}</p>
                <ul>
                  {q.document.mcq.options.map((o) => (
                    <li key={o.id}>
                      {o.id}. {o.label}
                    </li>
                  ))}
                </ul>
                <p>
                  Correct answer: {q.document.mcq.correctOptionId} · Marks:{" "}
                  {q.document.mcq.maximumScore}
                </p>
                <AdditionalQuestionsPreview
                  questions={q.document.mcq.additionalQuestions}
                />
              </details>
              <button
                disabled={busy}
                onClick={() => {
                  if (
                    dirty &&
                    !window.confirm("Discard the unsaved bank question edits?")
                  )
                    return;
                  setDirty(false);
                  setSelected(q);
                  setHistory([]);
                }}
              >
                Edit bank {q.code}
              </button>
              <button disabled={busy} onClick={() => void toggle(q)}>
                {q.active ? "Archive" : "Reactivate"} bank {q.code}
              </button>
              <button
                disabled={busy}
                onClick={async () => {
                  try {
                    setHistory(await api(`question-bank/${q.id}/revisions`));
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                History bank {q.code}
              </button>
            </article>
          ))}
          <button
            disabled={busy || offset === 0}
            onClick={() => setOffset(Math.max(0, offset - 50))}
          >
            Previous questions
          </button>
          <button
            disabled={busy || offset + 50 >= total}
            onClick={() => setOffset(offset + 50)}
          >
            Next questions
          </button>
          {history.length > 0 && (
            <section>
              <h3>Question revision history</h3>
              {history.map((h) => (
                <details key={h.version}>
                  <summary>
                    Version {h.version}: {h.document.title} ·{" "}
                    {h.document.active ? "Active" : "Archived"}
                  </summary>
                  <p>{h.document.prompt}</p>
                  <ul>
                    {h.document.mcq.options.map((o) => (
                      <li key={o.id}>
                        {o.id}. {o.label}
                      </li>
                    ))}
                  </ul>
                  <p>
                    Correct answer: {h.document.mcq.correctOptionId} · Marks:{" "}
                    {h.document.mcq.maximumScore}
                  </p>
                  <AdditionalQuestionsPreview
                    questions={h.document.mcq.additionalQuestions}
                  />
                </details>
              ))}
            </section>
          )}
        </section>
      </div>
    </div>
  );
}

export function BankStationCopy({
  examId,
  programme,
  position,
  copy,
}: {
  examId: string;
  programme: string;
  position: number;
  copy: (body: unknown) => Promise<void>;
}) {
  const [items, setItems] = useState<BankQuestion[]>([]),
    [search, setSearch] = useState(""),
    [chosen, setChosen] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    setChosen("");
    api(`question-bank?${new URLSearchParams({ programme, search })}`)
      .then((r) => {
        if (live) {
          setItems(r.items);
          setError("");
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [programme, search, examId]);
  const q = items.find((x) => x.id === chosen);
  return (
    <section>
      <h2>Create Question station from bank</h2>
      <p>
        The prompt, choices and answer key are copied into this examination.
        Later bank edits do not change this station.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <label>
        Find bank question
        <input
          aria-label="Find bank question"
          value={search}
          maxLength={100}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <label>
        Choose bank question
        <select
          aria-label="Choose bank question"
          value={chosen}
          onChange={(e) => setChosen(e.target.value)}
        >
          <option value="">Select an active question</option>
          {items.map((x) => (
            <option key={x.id} value={x.id}>
              {x.code}: {x.document.title} (v{x.version})
            </option>
          ))}
        </select>
      </label>
      {q && (
        <form
          key={`${examId}-${q.id}-${q.version}-${position}`}
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setBusy(true);
            try {
              await copy({
                questionId: q.id,
                questionVersion: q.version,
                code: f.get("code"),
                name: f.get("name"),
                position: Number(f.get("position")),
                durationSeconds: Number(f.get("durationSeconds")),
                resultWeight: Number(f.get("resultWeight")),
              });
              setChosen("");
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <p>{q.document.prompt}</p>
          <p>
            Correct answer: {q.document.mcq.correctOptionId} · Marks:{" "}
            {q.document.mcq.maximumScore}
          </p>
          <AdditionalQuestionsPreview
            questions={q.document.mcq.additionalQuestions}
          />
          <fieldset disabled={busy}>
            {[
              ["code", "Copied station code", "text", q.code],
              ["name", "Copied station name", "text", q.document.title],
              ["position", "Copied station position", "number", position],
              ["durationSeconds", "Copied station seconds", "number", 600],
              ["resultWeight", "Copied station weight", "number", 1],
            ].map(([name, label, type, value]) => (
              <label key={name}>
                {label}
                <input
                  name={String(name)}
                  aria-label={String(label)}
                  type={String(type)}
                  required
                  readOnly={name === "durationSeconds"}
                  defaultValue={value}
                  min={name === "durationSeconds" ? 30 : 1}
                  max={
                    name === "durationSeconds"
                      ? 7200
                      : name === "resultWeight"
                        ? 10000
                        : 1000
                  }
                />
              </label>
            ))}
            <button type="submit">Copy question to station</button>
          </fieldset>
        </form>
      )}
    </section>
  );
}
