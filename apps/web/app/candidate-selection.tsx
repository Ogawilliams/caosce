"use client";
import { useEffect, useState } from "react";
import { api, ApiError } from "./api";
type Candidate = { id: string; full_name: string; matric_number: string };
type Choice = Candidate & { examinationNumber: string };
type Pending = {
  csv: string;
  version: number;
  previewHash: string;
  operationId: string;
};
const cell = (v: string) => `"${v.replaceAll('"', '""')}"`;
export function CandidateSelection({
  examId,
  candidates,
  disabled,
  onLocked,
  onAssigned,
}: {
  examId: string;
  candidates: Candidate[];
  disabled: boolean;
  onLocked: (locked: boolean) => void;
  onAssigned: () => Promise<void>;
}) {
  const [selected, setSelected] = useState<Choice[]>([]),
    [busy, setBusy] = useState(false),
    [pending, setPending] = useState<Pending | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    onLocked(busy || !!pending);
    return () => onLocked(false);
  }, [busy, pending, onLocked]);
  const locked = disabled || busy || !!pending;
  async function commit(body: Pending) {
    setPending(body);
    try {
      const receipt = await api(
        `examinations/${examId}/candidate-import/commit`,
        { method: "POST", body: JSON.stringify(body) },
      );
      setPending(null);
      setSelected([]);
      setNotice(`${receipt.assigned} candidate(s) added to the examination.`);
      await onAssigned();
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) setPending(null);
      throw e;
    }
  }
  async function add() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (pending) {
        await commit(pending);
        return;
      }
      const csv =
        "matricNumber,examinationNumber\r\n" +
        selected
          .map(
            (c) =>
              `${cell(c.matric_number)},${cell(c.examinationNumber.trim())}`,
          )
          .join("\r\n");
      const report = await api(
        `examinations/${examId}/candidate-import/preview`,
        { method: "POST", body: JSON.stringify({ csv }) },
      );
      if (!report.ready) {
        const errors = [
          ...report.errors,
          ...report.rows.flatMap((r: { fullName: string; errors: string[] }) =>
            r.errors.map((e) => `${r.fullName}: ${e}`),
          ),
        ];
        throw new Error(
          errors.join(" ") ||
            "Check examination numbers and remaining capacity.",
        );
      }
      await commit({
        csv,
        version: report.version,
        previewHash: report.previewHash,
        operationId: crypto.randomUUID(),
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="station-section candidate-selection"
      aria-label="Select candidates for examination"
    >
      <h3>Select candidates to add</h3>
      <p>
        Tick candidates from the search results, then enter an examination
        number for each selected candidate. Selections stay while you search or
        change pages. All selected candidates are added together, or none are
        added if a check fails.
      </p>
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
      <div className="actions">
        <button
          type="button"
          disabled={locked || !candidates.length || selected.length >= 500}
          onClick={() =>
            setSelected((v) =>
              [
                ...v,
                ...candidates
                  .filter((c) => !v.some((s) => s.id === c.id))
                  .map((c) => ({ ...c, examinationNumber: "" })),
              ].slice(0, 500),
            )
          }
        >
          Select this page
        </button>
        <button
          type="button"
          disabled={locked || !selected.length}
          onClick={() => setSelected([])}
        >
          Clear selection
        </button>
      </div>
      <ul className="register">
        {candidates.map((c) => (
          <li key={c.id}>
            <label className="checkbox">
              <input
                type="checkbox"
                aria-label={`Select ${c.full_name} (${c.matric_number})`}
                checked={selected.some((s) => s.id === c.id)}
                disabled={
                  locked ||
                  (selected.length >= 500 &&
                    !selected.some((s) => s.id === c.id))
                }
                onChange={(e) =>
                  setSelected((v) =>
                    e.target.checked
                      ? [...v, { ...c, examinationNumber: "" }]
                      : v.filter((s) => s.id !== c.id),
                  )
                }
              />
              {c.full_name} · {c.matric_number}
            </label>
          </li>
        ))}
      </ul>
      <p>{selected.length} selected (maximum 500 per batch).</p>
      {selected.map((c) => (
        <label key={c.id}>
          Examination number for {c.full_name} ({c.matric_number})
          <input
            aria-label={`Examination number for ${c.matric_number}`}
            minLength={2}
            maxLength={60}
            required
            disabled={locked}
            value={c.examinationNumber}
            onChange={(e) =>
              setSelected((v) =>
                v.map((s) =>
                  s.id === c.id
                    ? { ...s, examinationNumber: e.target.value }
                    : s,
                ),
              )
            }
          />
        </label>
      ))}
      <button
        type="button"
        className="primary"
        disabled={
          disabled ||
          busy ||
          (!pending &&
            (!selected.length ||
              selected.some((c) => c.examinationNumber.trim().length < 2)))
        }
        onClick={() => void add()}
      >
        {busy
          ? "Adding candidates..."
          : pending
            ? "Retry adding selected candidates"
            : "Add selected candidates"}
      </button>
      {pending && (
        <p className="notice">
          The last request is not confirmed. Retry sends the same request and
          cannot add duplicate assignments. Editing is locked until it is
          confirmed.
        </p>
      )}
    </section>
  );
}
