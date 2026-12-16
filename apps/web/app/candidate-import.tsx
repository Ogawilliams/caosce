"use client";
import { useRef, useState } from "react";
import { api, ApiError } from "./api";
type Preview = {
  previewHash: string;
  ready: boolean;
  total: number;
  valid: number;
  rows: {
    row: number;
    values: {
      fullName: string;
      matricNumber: string;
      programmeCode: string;
      level: string;
      academicSession: string;
    };
    errors: string[];
  }[];
};
export function CandidateImport({
  onImported,
}: {
  onImported: () => Promise<void>;
}) {
  const [csv, setCsv] = useState(""),
    [fileName, setFileName] = useState(""),
    [report, setReport] = useState<Preview | null>(null),
    [operationId, setOperationId] = useState(""),
    [receipt, setReceipt] = useState<{
      importId: string;
      imported: number;
    } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [attempted, setAttempted] = useState(false);
  const generation = useRef(0);
  function template() {
    const content =
      "fullName,matricNumber,programmeCode,level,academicSession\r\n";
    const url = URL.createObjectURL(
      new Blob([content], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "caosce-candidate-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }
  async function preview() {
    setBusy(true);
    setError("");
    setReceipt(null);
    try {
      setReport(
        await api("candidates/import/preview", {
          method: "POST",
          body: JSON.stringify({ csv }),
        }),
      );
      setOperationId(crypto.randomUUID());
      setAttempted(false);
    } catch (e) {
      setReport(null);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function commit() {
    if (
      !report?.ready ||
      !window.confirm(
        `Register all ${report.total} candidates? This adds new records; it does not assign them to an examination.`,
      )
    )
      return;
    setBusy(true);
    setError("");
    setAttempted(true);
    try {
      const r = await api("candidates/import/commit", {
        method: "POST",
        body: JSON.stringify({
          csv,
          previewHash: report.previewHash,
          operationId,
        }),
      });
      setReceipt(r);
      setReport(null);
      setCsv("");
      try {
        await onImported();
      } catch {
        setError(
          "Candidates were imported. Refresh the page to reload the register.",
        );
      }
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && [400, 409].includes(e.status))
        setReport(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section style={{ gridColumn: "1 / -1", minWidth: 0 }}>
      <h2>Import candidates from CSV</h2>
      <p>
        Register up to 500 candidates at once. Download the template, fill it in
        and save as CSV UTF-8. Use NURSING or MIDWIFERY and an academic session
        such as 2026/2027. Preview checks the entire file before anything is
        saved.
      </p>
      <button type="button" disabled={busy} onClick={template}>
        Download candidate template
      </button>
      <label>
        Candidate CSV file
        <input
          aria-label="Candidate CSV file"
          type="file"
          accept=".csv,text/csv"
          disabled={busy}
          onChange={async (e) => {
            const token = ++generation.current;
            const file = e.target.files?.[0];
            setCsv("");
            setFileName("");
            setReport(null);
            setReceipt(null);
            setError("");
            setAttempted(false);
            if (!file) return;
            try {
              if (file.size > 120000)
                throw new Error("Choose a CSV file no larger than 120 KB.");
              const text = new TextDecoder("utf-8", { fatal: true }).decode(
                await file.arrayBuffer(),
              );
              if (token === generation.current) {
                setCsv(text);
                setFileName(file.name);
              }
            } catch (e) {
              if (token === generation.current) setError((e as Error).message);
            }
          }}
        />
      </label>
      {fileName && <p>Selected file: {fileName}</p>}
      <button
        type="button"
        disabled={busy || !csv}
        onClick={() => void preview()}
      >
        Preview candidate import
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {receipt && (
        <p className="notice" role="status">
          Imported {receipt.imported} candidate(s). Import reference:{" "}
          {receipt.importId}
        </p>
      )}
      {report && (
        <>
          <p className={report.ready ? "notice" : "error"} role="status">
            {report.valid} of {report.total} rows valid.{" "}
            {report.ready
              ? "Ready to import."
              : "Nothing saved. Correct every reported error and upload the file again."}
          </p>
          <div style={{ overflowX: "auto", maxHeight: 480, overflowY: "auto" }}>
            <table className="import-preview">
              <thead>
                <tr>
                  {[
                    "CSV row",
                    "Candidate name",
                    "Matric number",
                    "Programme",
                    "Level",
                    "Session",
                    "Validation",
                  ].map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.rows.map((r) => (
                  <tr key={r.row}>
                    <td>{r.row}</td>
                    <td>{r.values.fullName}</td>
                    <td>{r.values.matricNumber}</td>
                    <td>{r.values.programmeCode}</td>
                    <td>{r.values.level}</td>
                    <td>{r.values.academicSession}</td>
                    <td>{r.errors.length ? r.errors.join(" ") : "Valid"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            className="primary"
            disabled={busy || !report.ready}
            onClick={() => void commit()}
          >
            {busy
              ? "Working..."
              : attempted
                ? "Retry candidate import"
                : "Import validated candidates"}
          </button>
        </>
      )}
      <p className="muted">
        Existing matriculation numbers are never overwritten. Any invalid or
        duplicate row blocks the whole import. Examination assignments are added
        separately.
      </p>
    </section>
  );
}
