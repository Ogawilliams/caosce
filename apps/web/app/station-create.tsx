"use client";
import { FormEvent, useEffect, useState } from "react";
import { api } from "./api";
export function StationCreate({
  examId,
  stations,
  onCreated,
}: {
  examId: string;
  stations: { position: number; active: boolean }[];
  onCreated: (station: any, configure: boolean) => Promise<void>;
}) {
  const [kind, setKind] = useState("ASSESSED"),
    [position, setPosition] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const available = [1, 2, 3, 4, 5, 6].filter(
    (p) =>
      !stations.some((s) => s.active && s.position === p) &&
      (p % 2 ? "ASSESSED" : "QUESTION") === kind,
  );
  useEffect(() => {
    if (!available.includes(Number(position)))
      setPosition(String(available[0] ?? ""));
  }, [kind, stations, position]);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form);
    const configure =
      (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
        "data-configure",
      ) === "true";
    setBusy(true);
    setError("");
    try {
      const s = await api(`examinations/${examId}/stations/shell`, {
        method: "POST",
        body: JSON.stringify({
          stationType: kind,
          name: f.get("name"),
          code: f.get("code"),
          position: Number(position),
        }),
      });
      form.reset();
      await onCreated(s, configure);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Create station basics">
      <h2>Create station</h2>
      <p>
        Start with the basic details. Add questions, checklists, maximum marks
        and examiners in Station configuration afterward.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <form onSubmit={create}>
        <fieldset className="station-basic-fields" disabled={busy}>
          <label>
            Station type
            <select
              aria-label="New station type"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              <option value="ASSESSED">Procedure station</option>
              <option value="QUESTION">Question station</option>
            </select>
          </label>
          <label>
            Station name
            <input
              aria-label="New station name"
              name="name"
              required
              minLength={2}
              maxLength={160}
              placeholder={
                kind === "ASSESSED"
                  ? "For example, medication administration"
                  : "For example, medication safety questions"
              }
            />
          </label>
          <label>
            Station code
            <input
              aria-label="New station code"
              name="code"
              required
              maxLength={30}
              pattern="[A-Za-z0-9][A-Za-z0-9_-]*"
              placeholder={kind === "ASSESSED" ? "PROC-01" : "CBT-02"}
            />
          </label>
          <label>
            Station number
            <select
              aria-label="New station number"
              required
              value={position}
              onChange={(e) => setPosition(e.target.value)}
            >
              <option value="">No free position for this type</option>
              {available.map((p) => (
                <option key={p} value={p}>
                  Station {p}
                </option>
              ))}
            </select>
          </label>
          <p className="muted">
            Procedure: 1, 3, 5. Question: 2, 4, 6. Each station lasts exactly 10
            minutes. Only unused numbers are offered.
          </p>
          {!available.length && (
            <p className="notice">
              All three {kind === "ASSESSED" ? "Procedure" : "Question"}{" "}
              positions are already in use. Configure an existing station or
              choose the other type.
            </p>
          )}
          <div className="actions">
            <button className="primary" disabled={busy || !available.length}>
              Create station
            </button>
            <button data-configure="true" disabled={busy || !available.length}>
              Create and configure
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
