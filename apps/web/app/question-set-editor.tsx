"use client";
import { useEffect, useState } from "react";
export type AdditionalQuestion = {
  id: string;
  prompt: string;
  options: { id: string; label: string }[];
  correctOptionId: string;
  maximumScore: number;
};
export function AdditionalQuestionsEditor({
  initial = [],
  onDirty,
  onQuestionsChange,
}: {
  initial?: AdditionalQuestion[];
  onDirty?: () => void;
  onQuestionsChange?: (questions: AdditionalQuestion[]) => void;
}) {
  const [questions, setQuestions] = useState(initial);
  useEffect(() => {
    onQuestionsChange?.(questions);
  }, [questions, onQuestionsChange]);
  const update = (id: string, patch: Partial<AdditionalQuestion>) =>
    setQuestions((v) => v.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  return (
    <section className="station-section">
      <h4>Additional questions in this station</h4>
      <p>
        The first question uses the prompt and choices above. Add more questions
        below; the entire station still lasts ten minutes. Up to 50 questions
        and 1,000 total marks.
      </p>
      <input
        type="hidden"
        name="additionalQuestions"
        value={JSON.stringify(questions)}
      />
      {questions.map((q, i) => (
        <fieldset key={q.id}>
          <legend>Additional question {i + 2}</legend>
          <label>
            Question prompt
            <textarea
              required
              maxLength={2000}
              value={q.prompt}
              onChange={(e) => update(q.id, { prompt: e.target.value })}
            />
          </label>
          {q.options.map((o) => (
            <label key={o.id}>
              Choice {o.id}
              <input
                required
                maxLength={500}
                value={o.label}
                onChange={(e) =>
                  update(q.id, {
                    options: q.options.map((v) =>
                      v.id === o.id ? { ...v, label: e.target.value } : v,
                    ),
                  })
                }
              />
            </label>
          ))}
          <label>
            Correct answer
            <select
              aria-label="Correct answer"
              value={q.correctOptionId}
              onChange={(e) =>
                update(q.id, { correctOptionId: e.target.value })
              }
            >
              {["A", "B", "C", "D"].map((id) => (
                <option key={id}>{id}</option>
              ))}
            </select>
          </label>
          <label>
            Marks for this question
            <input
              type="number"
              required
              min={1}
              max={1000}
              value={q.maximumScore}
              onChange={(e) =>
                update(q.id, { maximumScore: Number(e.target.value) })
              }
            />
          </label>
          <button
            type="button"
            onClick={() => {
              onDirty?.();
              setQuestions((v) => v.filter((v) => v.id !== q.id));
            }}
          >
            Remove question {i + 2}
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        disabled={questions.length >= 49}
        onClick={() => {
          onDirty?.();
          setQuestions((v) => [
            ...v,
            {
              id: crypto.randomUUID(),
              prompt: "",
              options: ["A", "B", "C", "D"].map((id) => ({ id, label: "" })),
              correctOptionId: "A",
              maximumScore: 1,
            },
          ]);
        }}
      >
        Add another question
      </button>
    </section>
  );
}
export function AdditionalQuestionsPreview({
  questions = [],
}: {
  questions?: AdditionalQuestion[];
}) {
  if (!questions.length) return null;
  return (
    <section>
      <h4>{questions.length} additional questions</h4>
      {questions.map((q, i) => (
        <details key={q.id}>
          <summary>
            Question {i + 2}: {q.prompt}
          </summary>
          <ul>
            {q.options.map((o) => (
              <li key={o.id}>
                {o.id}. {o.label}
              </li>
            ))}
          </ul>
          <p>
            Correct answer: {q.correctOptionId} · Marks: {q.maximumScore}
          </p>
        </details>
      ))}
    </section>
  );
}
