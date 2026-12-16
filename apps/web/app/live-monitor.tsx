"use client";
import { useEffect, useState } from "react";
import { api } from "./api";
type Row = {
  candidate_id: string;
  examination_number: string;
  full_name: string;
  phase: string | null;
  team_name: string | null;
  station_position: number | null;
  station_type: string | null;
  completed: number;
  deadline: string | null;
  signed_in: boolean;
  pairing_required: boolean;
  correct_pairing: boolean;
  overdue: boolean;
};
type Monitor = { examination: { observed_at: string }; candidates: Row[] };
export function LiveMonitor({ examId }: { examId: string }) {
  const [data, setData] = useState<Monitor | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setData(null);
    setError("");
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const r = await api(`examinations/${examId}/live-monitor`);
        if (active) {
          setData(r);
          setError("");
        }
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        if (active) timer = setTimeout(load, 5000);
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [examId]);
  return (
    <section className="station-section" aria-label="Live examination monitor">
      <h2>Live examination monitor</h2>
      <p>
        Refreshes every five seconds. This shows saved server status, not proof
        that a laptop is online. Timers continue during sign-in and movement.
      </p>
      {error && (
        <p role="alert" className="error">
          Monitoring refresh failed: {error}. Any displayed status is from the
          last successful refresh.
        </p>
      )}
      {data && (
        <>
          <p className="muted">
            Last successful refresh:{" "}
            {new Date(data.examination.observed_at).toLocaleTimeString()}
          </p>
          <div className="monitor-table-wrap">
            <table className="monitor-table">
              <thead>
                <tr>
                  <th>Candidate</th>
                  <th>Team</th>
                  <th>Status</th>
                  <th>Station</th>
                  <th>Completed</th>
                  <th>Station deadline</th>
                  <th>Access</th>
                </tr>
              </thead>
              <tbody>
                {data.candidates.map((c) => (
                  <tr key={c.candidate_id}>
                    <td>
                      {c.full_name}
                      <br />
                      {c.examination_number}
                    </td>
                    <td>{c.team_name ?? "Individual"}</td>
                    <td>
                      {c.phase ?? "Not started"}
                      {c.overdue && (
                        <strong className="error">
                          {" "}
                          · Awaiting timer processing
                        </strong>
                      )}
                    </td>
                    <td>
                      {c.station_position
                        ? `${c.station_position} · ${c.station_type === "ASSESSED" ? "Procedure" : "Question"}`
                        : "—"}
                    </td>
                    <td>{c.completed}/6</td>
                    <td>
                      {c.phase === "RUNNING" && c.deadline
                        ? new Date(c.deadline).toLocaleTimeString()
                        : "—"}
                    </td>
                    <td>
                      {c.phase === "FINISHED" || c.phase === "CANCELLED"
                        ? "Ended"
                        : !c.signed_in
                          ? "Sign-in needed"
                          : c.pairing_required
                            ? c.correct_pairing
                              ? "Correct station browser"
                              : "Station hand-off needed"
                            : "Signed in · logical mode"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.candidates.length && <p>No candidates assigned.</p>}
        </>
      )}
    </section>
  );
}
