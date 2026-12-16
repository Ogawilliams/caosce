"use client";
import { FormEvent, useEffect, useState } from "react";
import { api, ApiError } from "./api";
type Review = {
  id: string;
  version: number;
  proposed_score: number;
  maximum_score: number;
  feedback: string;
  created_at: string;
  actor_id: string;
  reviewer_name: string;
};
type Answer = {
  automatic_score?: {
    score: number;
    maximum_score: number;
    algorithm: string;
  } | null;
  attempt_id: string;
  position: number;
  snapshot: { code: string; name: string; candidateInstructions: string };
  response: string;
  outcome: string;
  finished_at: string;
  candidate_snapshot: { fullName: string; examinationNumber: string };
  reviews: Review[];
};
type Input = {
  version: number;
  operationId: string;
  proposedScore: number;
  maximumScore: number;
  feedback: string;
};
export function QuestionReviews({
  exams,
  onUnsavedChange,
}: {
  exams: { id: string; title: string }[];
  onUnsavedChange: (v: boolean) => void;
}) {
  const [examId, setExamId] = useState("");
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    onUnsavedChange(dirty);
    return () => onUnsavedChange(false);
  }, [dirty, onUnsavedChange]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  return (
    <section>
      <h2>Question results and legacy answer review</h2>
      <p>
        Procedure stations are graded by examiners using checklists. This screen
        shows finalized Question-station answers and software-calculated scores.
      </p>
      <p className="notice">
        Multiple-choice Question scores are calculated automatically from the
        saved answer key. Legacy written answers retain provisional reviews.
        Final result publication remains separate.
      </p>
      <label>
        Examination for question review
        <select
          aria-label="Examination for question review"
          value={examId}
          onChange={(e) => {
            if (
              dirty &&
              !window.confirm(
                "Leave unsaved or unconfirmed question review entries?",
              )
            )
              return;
            setDirty(false);
            setExamId(e.target.value);
          }}
        >
          <option value="">Choose an examination</option>
          {exams.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title}
            </option>
          ))}
        </select>
      </label>
      {examId && <AnswerList key={examId} examId={examId} onDirty={setDirty} />}
    </section>
  );
}
function AnswerList({
  examId,
  onDirty,
}: {
  examId: string;
  onDirty: (v: boolean) => void;
}) {
  const [answers, setAnswers] = useState<Answer[]>([]),
    [selected, setSelected] = useState(""),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [dirty, setDirty] = useState(false);
  useEffect(() => {
    let active = true;
    api(`examinations/${examId}/question-responses`)
      .then((a) => {
        if (active) setAnswers(a);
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
  }, [examId]);
  const key = (a: Answer) => `${a.attempt_id}/${a.position}`;
  const answer = answers.find((a) => key(a) === selected);
  async function refresh() {
    if (
      dirty &&
      !window.confirm(
        "Refresh and discard local review entries? An unconfirmed save may already be stored.",
      )
    )
      return;
    setLoading(true);
    setError("");
    try {
      setAnswers(await api(`examinations/${examId}/question-responses`));
      setSelected("");
      setDirty(false);
      onDirty(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <button disabled={loading} onClick={refresh}>
        Refresh question answers
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">Loading finalized answers...</p>
      ) : (
        <>
          <p>{answers.length} finalized Question answer(s)</p>
          <label>
            Question answer
            <select
              aria-label="Question answer"
              value={selected}
              onChange={(e) => {
                if (
                  dirty &&
                  !window.confirm(
                    "Leave unsaved or unconfirmed review entries?",
                  )
                )
                  return;
                setSelected(e.target.value);
                setDirty(false);
                onDirty(false);
              }}
            >
              <option value="">Choose an answer</option>
              {answers.map((a) => (
                <option key={key(a)} value={key(a)}>
                  {a.candidate_snapshot.examinationNumber} - {a.snapshot.code} -{" "}
                  {a.candidate_snapshot.fullName}
                </option>
              ))}
            </select>
          </label>
          {answer && (
            <ReviewForm
              key={`${selected}/${answer.reviews[0]?.version ?? 0}`}
              examId={examId}
              answer={answer}
              onDirty={(v) => {
                setDirty(v);
                onDirty(v);
              }}
              onSaved={async () => {
                setDirty(false);
                onDirty(false);
                setAnswers(
                  await api(`examinations/${examId}/question-responses`),
                );
              }}
            />
          )}
        </>
      )}
    </>
  );
}
function ReviewForm({
  examId,
  answer,
  onDirty,
  onSaved,
}: {
  examId: string;
  answer: Answer;
  onDirty: (v: boolean) => void;
  onSaved: () => Promise<void>;
}) {
  const latest = answer.reviews[0];
  const [pending, setPending] = useState<Input | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  async function send(input: Input) {
    setBusy(true);
    setError("");
    setPending(input);
    onDirty(true);
    try {
      await api(
        `examinations/${examId}/attempts/${answer.attempt_id}/stations/${answer.position}/question-review`,
        { method: "POST", body: JSON.stringify(input) },
      );
      setPending(null);
      onDirty(false);
      setNotice("Provisional review saved.");
      await onSaved();
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && e.status < 500) setPending(null);
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    send({
      version: latest?.version ?? 0,
      operationId: crypto.randomUUID(),
      proposedScore: Number(values.get("score")),
      maximumScore: Number(values.get("maximum")),
      feedback: String(values.get("feedback")),
    });
  }
  if (answer.automatic_score)
    return (
      <article className="station-card">
        <h3>
          {answer.snapshot.code} - {answer.snapshot.name}
        </h3>
        <p>
          {answer.candidate_snapshot.fullName} -{" "}
          {answer.candidate_snapshot.examinationNumber}
        </p>
        <h4>Question prompt</h4>
        <p className="instructions">{answer.snapshot.candidateInstructions}</p>
        <p>Selected answer: {answer.response || "Unanswered"}</p>
        <p>Answer status: {answer.outcome}</p>
        <h4>
          Automatic score: {answer.automatic_score.score} /{" "}
          {answer.automatic_score.maximum_score}
        </h4>
        <p>
          Calculated by the software using the frozen correct-answer key. Manual
          scores cannot replace this calculation.
        </p>
      </article>
    );
  return (
    <article className="station-card">
      <h3>
        {answer.snapshot.code} - {answer.snapshot.name}
      </h3>
      <p>
        {answer.candidate_snapshot.fullName} -{" "}
        {answer.candidate_snapshot.examinationNumber}
      </p>
      <p>Answer status: {answer.outcome}</p>
      <h4>Question prompt</h4>
      <p className="instructions">{answer.snapshot.candidateInstructions}</p>
      <h4>Student answer</h4>
      <p className="instructions">
        {answer.response || "No written answer was saved."}
      </p>
      <p>Review revision: {latest?.version ?? 0}</p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <form
        onSubmit={submit}
        onChange={() => {
          onDirty(true);
          setNotice("");
        }}
      >
        <fieldset disabled={busy || !!pending}>
          <legend>Provisional Question review</legend>
          <div className="fields">
            <label>
              Proposed score
              <input
                aria-label="Proposed score"
                name="score"
                type="number"
                min={0}
                max={1000}
                required
                defaultValue={latest?.proposed_score ?? 0}
              />
            </label>
            <label>
              Provisional maximum score
              <input
                aria-label="Provisional maximum score"
                name="maximum"
                type="number"
                min={1}
                max={1000}
                required
                defaultValue={latest?.maximum_score ?? 10}
              />
            </label>
          </div>
          <label>
            Review feedback
            <textarea
              aria-label="Review feedback"
              name="feedback"
              rows={4}
              minLength={3}
              maxLength={4000}
              required
              defaultValue={latest?.feedback ?? ""}
            />
          </label>
          <button type="submit">Save provisional review</button>
        </fieldset>
      </form>
      {pending && (
        <>
          <p className="notice">
            The save is unconfirmed. Retry the same request before making
            another change, or refresh to inspect the stored review.
          </p>
          <button disabled={busy} onClick={() => send(pending)}>
            Retry question review save
          </button>
        </>
      )}
      <details>
        <summary>Question review history</summary>
        {answer.reviews.length ? (
          answer.reviews.map((r) => (
            <section key={r.id}>
              <h4>
                Revision {r.version}: {r.proposed_score} / {r.maximum_score}
              </h4>
              <p className="instructions">{r.feedback}</p>
              <p>
                Reviewer: {r.reviewer_name} -{" "}
                {new Date(r.created_at).toLocaleString()}
              </p>
            </section>
          ))
        ) : (
          <p>No reviews yet.</p>
        )}
      </details>
    </article>
  );
}
