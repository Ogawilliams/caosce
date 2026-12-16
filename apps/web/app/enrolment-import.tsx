"use client";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
type Preview = {
  previewHash: string;
  version: number;
  ready: boolean;
  total: number;
  valid: number;
  current: number;
  capacity: number;
  errors: string[];
  rows: {
    row: number;
    matricNumber: string;
    examinationNumber: string;
    fullName: string;
    reactivating: boolean;
    errors: string[];
  }[];
};
export function EnrolmentImport({
  examId,
  title,
  onImported,
  onBusyChange,
}: {
  examId: string;
  title: string;
  onImported: () => Promise<void>;
  onBusyChange: (busy: boolean) => void;
}) {
  const [csv, setCsv] = useState(""),
    [filename, setFilename] = useState(""),
    [report, setReport] = useState<Preview | null>(null),
    [operationId, setOperationId] = useState(""),
    [receipt, setReceipt] = useState<{
      importId: string;
      assigned: number;
      reactivated: number;
    } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [attempted, setAttempted] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    onBusyChange(busy);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);
  function template() {
    const url = URL.createObjectURL(
      new Blob(["matricNumber,examinationNumber\r\n"], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "caosce-assignment-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }
  async function preview() {
    setBusy(true);
    setError("");
    setReceipt(null);
    try {
      setReport(
        await api(`examinations/${examId}/candidate-import/preview`, {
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
      !window.confirm(`Assign all ${report.total} candidates to ${title}?`)
    )
      return;
    setBusy(true);
    setError("");
    setAttempted(true);
    try {
      const r = await api(`examinations/${examId}/candidate-import/commit`, {
        method: "POST",
        body: JSON.stringify({
          csv,
          version: report.version,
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
        setError("Assignments were saved. Refresh to reload the roster.");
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
    <section style={{ minWidth: 0 }}>
      <h2>Import candidate assignments</h2>
      <p>
        Assign registered candidates to <strong>{title}</strong>. Upload up to
        500 rows using matriculation number and examination number. Programme,
        academic session, active status, reserved numbers and remaining places
        are checked before saving.
      </p>
      <button type="button" disabled={busy} onClick={template}>
        Download assignment template
      </button>
      <label>
        Assignment CSV file
        <input
          aria-label="Assignment CSV file"
          type="file"
          accept=".csv,text/csv"
          disabled={busy}
          onChange={async (e) => {
            const token = ++generation.current,
              file = e.target.files?.[0];
            setCsv("");
            setFilename("");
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
                setFilename(file.name);
              }
            } catch (e) {
              if (token === generation.current) setError((e as Error).message);
            }
          }}
        />
      </label>
      {filename && <p>Selected file: {filename}</p>}
      <button
        type="button"
        disabled={busy || !csv}
        onClick={() => void preview()}
      >
        Preview assignment import
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {receipt && (
        <p role="status" className="notice">
          Assigned {receipt.assigned} candidate(s), including{" "}
          {receipt.reactivated} reactivated assignment(s). Import reference:{" "}
          {receipt.importId}
        </p>
      )}
      {report && (
        <>
          <p role="status" className={report.ready ? "notice" : "error"}>
            {report.valid} of {report.total} rows valid.{" "}
            {report.ready
              ? "Ready to assign."
              : "Nothing saved. Correct all errors before importing."}
          </p>
          <p>
            {report.current} already assigned · Capacity {report.capacity}
          </p>
          {report.errors.map((e) => (
            <p className="error" key={e}>
              {e}
            </p>
          ))}
          <div style={{ overflowX: "auto", maxHeight: 480, overflowY: "auto" }}>
            <table className="import-preview">
              <thead>
                <tr>
                  {[
                    "CSV row",
                    "Candidate name",
                    "Matric number",
                    "Examination number",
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
                    <td>{r.fullName || "Not found"}</td>
                    <td>{r.matricNumber}</td>
                    <td>{r.examinationNumber}</td>
                    <td>
                      {r.errors.length
                        ? r.errors.join(" ")
                        : r.reactivating
                          ? "Valid · Reactivate"
                          : "Valid"}
                    </td>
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
                ? "Retry assignment import"
                : "Import validated assignments"}
          </button>
        </>
      )}
      <p className="muted">
        No candidates are registered or removed by this import. All assignments
        save together. Keep this page open and retry if the connection drops
        while saving.
      </p>
    </section>
  );
}
