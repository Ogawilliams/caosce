"use client";
import { useEffect, useState } from "react";
import { StationDeviceSetup } from "./station-devices";
import { api, ApiError } from "./api";
type Member = { candidateId: string; startPosition: number; route?: number[] };
type Plan = {
  id: string;
  name: string;
  version: number;
  active: boolean;
  require_station_pairing: boolean;
  members: Member[];
  ready_count: number;
  run: { startedAt: string; firstDeadline: string } | null;
};
type Candidate = {
  candidate_id: string;
  full_name: string;
  examination_number: string;
};
export function TeamPlans({
  examId,
  status,
  candidates,
  onStarted,
}: {
  examId: string;
  status: string;
  candidates: Candidate[];
  onStarted?: () => Promise<void>;
}) {
  const [plans, setPlans] = useState<Plan[]>([]),
    [name, setName] = useState(""),
    [members, setMembers] = useState<string[]>(Array(6).fill("")),
    [editing, setEditing] = useState<Plan | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [pending, setPending] = useState<{ id: string; body: unknown } | null>(
      null,
    );
  const [requirePairing, setRequirePairing] = useState(true);
  const [pairingEnabled, setPairingEnabled] = useState(true);
  useEffect(() => {
    void api("candidate/access-policy")
      .then((p) => setPairingEnabled(p.browserPairingRequired))
      .catch(() => {});
  }, []);
  const [pendingStart, setPendingStart] = useState<{
    id: string;
    body: unknown;
  } | null>(null);
  async function startTeam(p: { id: string; body: unknown }) {
    setBusy(true);
    setError("");
    setNotice("");
    setPendingStart(p);
    try {
      await api(`examinations/${examId}/team-plans/${p.id}/start`, {
        method: "POST",
        body: JSON.stringify(p.body),
      });
      setPendingStart(null);
      await load();
      await onStarted?.();
      setNotice(
        "All six candidates started together. Their timers continue automatically.",
      );
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) {
        setPendingStart(null);
        void load().catch(() => {});
      }
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function load() {
    const data = await api(`examinations/${examId}/team-plans`);
    setPlans(data.plans);
  }
  useEffect(() => {
    void load().catch((e) => setError(e.message));
  }, [examId]);
  function reset() {
    setEditing(null);
    setRequirePairing(true);
    setName("");
    setMembers(Array(6).fill(""));
  }
  async function save(p: { id: string; body: unknown }) {
    setBusy(true);
    setError("");
    setNotice("");
    setPending(p);
    try {
      await api(`examinations/${examId}/team-plans/${p.id}`, {
        method: "PUT",
        body: JSON.stringify(p.body),
      });
      setPending(null);
      reset();
      await load();
      setNotice(
        "Team plan saved. This schedule does not start an examination or bind a laptop.",
      );
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) {
        setPending(null);
        void load().catch(() => {});
      }
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function edit(p: Plan) {
    setEditing(p);
    setRequirePairing(p.require_station_pairing);
    setName(p.name);
    setMembers(
      Array.from(
        { length: 6 },
        (_, i) =>
          p.members.find((m) => m.startPosition === i + 1)?.candidateId ?? "",
      ),
    );
    setError("");
    setNotice("");
  }
  const locked = status !== "DRAFT" || busy || !!pending || !!pendingStart;
  const label = (id: string) => {
    const c = candidates.find((c) => c.candidate_id === id);
    return c
      ? `${c.full_name} (${c.examination_number})`
      : "Candidate no longer in active roster";
  };
  return (
    <section className="station-section team-planner">
      <h2>Team rotation plans</h2>
      <p>
        Plan up to six candidates per team, each starting at a different
        station. Each rotation lasts 10 minutes; six rotations take 60 minutes.
        Odd stations are Procedure; even stations are Question.
      </p>
      <p className="notice">
        Save plans before opening the exam. Once all six admitted candidates
        have signed in and prepared their devices, an administrator can start
        the team together. Prepare the six station laptops and supervise
        candidate sign-out, movement and re-login at each boundary.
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
      {status === "DRAFT" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save({
              id: editing?.id ?? crypto.randomUUID(),
              body: {
                version: editing?.version ?? 0,
                name,
                active: true,
                requireStationPairing: requirePairing,
                members: members.flatMap((candidateId, i) =>
                  candidateId ? [{ candidateId, startPosition: i + 1 }] : [],
                ),
              },
            });
          }}
        >
          <fieldset disabled={locked}>
            <legend>{editing ? "Edit team plan" : "New team plan"}</legend>
            <label>
              Team name
              <input
                required
                minLength={2}
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            {pairingEnabled && (
              <>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={requirePairing}
                    onChange={(e) => setRequirePairing(e.target.checked)}
                  />
                  Require paired station browsers
                </label>
                <p className="muted">
                  Turn this off only for a logical preview. Without it, station
                  position is not enforced.
                </p>
              </>
            )}
            <div className="team-plan-slots">
              {members.map((id, i) => (
                <label key={i}>
                  Starting station {i + 1} ·{" "}
                  {i % 2 === 0 ? "Procedure" : "Question"}
                  <select
                    aria-label={`Starting station ${i + 1} candidate`}
                    value={id}
                    onChange={(e) =>
                      setMembers((v) =>
                        v.map((m, j) => (j === i ? e.target.value : m)),
                      )
                    }
                  >
                    <option value="">Unfilled</option>
                    {candidates.map((c) => (
                      <option key={c.candidate_id} value={c.candidate_id}>
                        {c.full_name} · {c.examination_number}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <button type="submit">Save team plan</button>
            {editing && (
              <button type="button" onClick={reset}>
                Cancel edit
              </button>
            )}
          </fieldset>
        </form>
      )}
      {pending && (
        <button disabled={busy} onClick={() => void save(pending)}>
          Retry original team save
        </button>
      )}
      <button
        disabled={busy}
        onClick={() => void load().catch((e) => setError(e.message))}
      >
        Refresh team plans
      </button>
      {plans.length === 0 && <p>No team plans saved yet.</p>}
      {pendingStart && (
        <button disabled={busy} onClick={() => void startTeam(pendingStart)}>
          Retry original team start
        </button>
      )}
      {plans.map((p) => (
        <article key={p.id} className="station-section">
          <h3>
            {p.name} · {p.active ? "Active plan" : "Archived plan"}
          </h3>
          <p>
            {p.members.length}/6 candidates ·{" "}
            {p.members.length === 6
              ? "All starting positions filled"
              : "Partial team: starting positions remain unfilled"}
          </p>
          <p>
            {pairingEnabled && p.require_station_pairing
              ? "Station browser enforcement enabled"
              : "Logical preview: station browser enforcement is off"}
          </p>
          {pairingEnabled && p.active && p.require_station_pairing && (
            <StationDeviceSetup
              examId={examId}
              planId={p.id}
              started={!!p.run}
            />
          )}
          {p.active && (
            <p>
              {p.run
                ? `Team started: ${new Date(p.run.startedAt).toLocaleString()}`
                : `${p.ready_count}/6 candidate attempts ready. Refresh after candidates sign in.`}
            </p>
          )}
          {status === "ACTIVE" && p.active && !p.run && (
            <button
              disabled={
                busy ||
                !!pending ||
                !!pendingStart ||
                p.members.length !== 6 ||
                p.ready_count !== 6
              }
              onClick={() => {
                if (
                  window.confirm(
                    "Start all six candidates now? Confirm their identity, correct starting stations and encrypted device saving are ready. Timers begin immediately and cannot restart.",
                  )
                )
                  void startTeam({
                    id: p.id,
                    body: {
                      version: p.version,
                      operationId: crypto.randomUUID(),
                      readyConfirmed: true,
                      reason:
                        "Invigilator confirmed all six candidates and starting stations ready",
                    },
                  });
              }}
            >
              Start team together
            </button>
          )}
          <div
            className="team-plan-table"
            tabIndex={0}
            aria-label={`${p.name} rotation table`}
          >
            <table>
              <caption>Station occupied in each ten-minute rotation</caption>
              <thead>
                <tr>
                  <th>Candidate</th>
                  {Array.from({ length: 6 }, (_, i) => (
                    <th key={i}>
                      {i * 10}–{(i + 1) * 10} min
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {p.members.map((m) => (
                  <tr key={m.candidateId}>
                    <th scope="row">{label(m.candidateId)}</th>
                    {m.route?.map((station, i) => (
                      <td key={i}>
                        S{station} · {station % 2 ? "Procedure" : "Question"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {status === "DRAFT" && (
            <>
              <button disabled={locked} onClick={() => edit(p)}>
                {p.active ? "Edit plan" : "Restore and edit"}
              </button>
              {p.active && (
                <button
                  disabled={locked}
                  onClick={() =>
                    void save({
                      id: p.id,
                      body: {
                        version: p.version,
                        name: p.name,
                        active: false,
                        members: p.members.map(
                          ({ candidateId, startPosition }) => ({
                            candidateId,
                            startPosition,
                          }),
                        ),
                      },
                    })
                  }
                >
                  Archive plan
                </button>
              )}
            </>
          )}
        </article>
      ))}
    </section>
  );
}
