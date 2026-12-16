"use client";
import { FormEvent, useEffect, useState } from "react";
import { api } from "./api";
type Device = {
  id: string;
  position: number;
  label: string;
  version: number;
  active: boolean;
  paired: boolean;
  claim_expires_at: string | null;
  expires_at: string;
};
export function StationDeviceSetup({
  examId,
  planId,
  started,
}: {
  examId: string;
  planId: string;
  started: boolean;
}) {
  const [devices, setDevices] = useState<Device[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [ticket, setTicket] = useState<{
      position: number;
      code: string;
      expiresAt: string;
    } | null>(null);
  async function load() {
    setDevices(
      (await api(`examinations/${examId}/team-plans/${planId}/station-devices`))
        .devices,
    );
  }
  useEffect(() => {
    void load().catch((e) => setError(e.message));
  }, [examId, planId]);
  async function issue(e: FormEvent<HTMLFormElement>, position: number) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const label = String(formData.get("label"));
    const reason = started
      ? String(formData.get("reason") ?? "")
      : "Invigilator assigned station laptop";
    if (
      started &&
      !window.confirm(
        "Replace this failed station browser now? Its old access and candidate session will be revoked immediately. All exam deadlines continue unchanged.",
      )
    )
      return;
    const d = devices.find((d) => d.position === position);
    setBusy(true);
    setError("");
    setTicket(null);
    try {
      const r = await api(
        `examinations/${examId}/team-plans/${planId}/station-devices/${position}/${started ? "replace" : "issue"}`,
        {
          method: "POST",
          body: JSON.stringify({
            version: d?.version ?? 0,
            label,
            reason,
            ...(started ? { confirmed: true } : {}),
          }),
        },
      );
      setTicket({ position, code: r.code, expiresAt: r.expiresAt });
      await load();
    } catch (e) {
      setError((e as Error).message + " Refresh before issuing another code.");
      void load().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  async function revoke(d: Device) {
    if (
      !window.confirm(
        `Revoke Station ${d.position} pairing? Candidates must sign in again after re-pairing.`,
      )
    )
      return;
    setBusy(true);
    setError("");
    setTicket(null);
    try {
      await api(
        `examinations/${examId}/team-plans/${planId}/station-devices/${d.position}/revoke`,
        {
          method: "POST",
          body: JSON.stringify({
            version: d.version,
            reason: "Invigilator revoked station browser",
          }),
        },
      );
      await load();
    } catch (e) {
      setError((e as Error).message);
      void load().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Station laptop pairing" className="station-section">
      <h4>Station laptop pairing</h4>
      <p>
        Issue a code, open the candidate page on that station laptop and enter
        it under Pair this station browser. Codes work once and expire after 15
        minutes. Pair all six before candidates sign in.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {ticket && (
        <p className="notice" role="status">
          Station {ticket.position} pairing code:{" "}
          <strong style={{ overflowWrap: "anywhere" }}>{ticket.code}</strong>
          <br />
          Valid until {new Date(ticket.expiresAt).toLocaleTimeString()}. The
          code is shown only now.
        </p>
      )}
      <button
        disabled={busy}
        onClick={() => void load().catch((e) => setError(e.message))}
      >
        Refresh station pairing
      </button>
      <div className="station-cards">
        {Array.from({ length: 6 }, (_, i) => i + 1).map((position) => {
          const d = devices.find((d) => d.position === position);
          const state =
            d?.active &&
            d.paired &&
            new Date(d.expires_at).getTime() > Date.now()
              ? "Paired"
              : d?.active &&
                  d.claim_expires_at &&
                  new Date(d.claim_expires_at).getTime() > Date.now()
                ? "Awaiting pairing"
                : "Not paired";
          return (
            <form
              key={`${position}-${d?.version ?? 0}`}
              onSubmit={(e) => void issue(e, position)}
            >
              <h5>
                Station {position} · {position % 2 ? "Procedure" : "Question"}
              </h5>
              <p>{state}</p>
              <label>
                Laptop label
                <input
                  name="label"
                  required
                  minLength={3}
                  maxLength={120}
                  defaultValue={d?.label ?? `Station ${position} laptop`}
                  disabled={busy}
                />
              </label>
              {started && (
                <label>
                  Reason for replacement
                  <textarea
                    name="reason"
                    required
                    minLength={10}
                    maxLength={500}
                    disabled={busy}
                  />
                </label>
              )}
              <>
                {started && (
                  <button disabled={busy || !d}>Replace failed laptop</button>
                )}
                {!started && (
                  <>
                    <button disabled={busy}>
                      {d ? "Issue replacement code" : "Issue pairing code"}
                    </button>
                    {d?.active && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void revoke(d)}
                      >
                        Revoke pairing
                      </button>
                    )}
                  </>
                )}
              </>
            </form>
          );
        })}
      </div>
      {started && (
        <p>
          Replacing a failed laptop revokes its old access immediately. Pair the
          backup and sign in again at the station currently assigned by the
          server. The original exam timer continues; expired answers cannot be
          recovered or resubmitted.
        </p>
      )}
    </section>
  );
}
export function StationDevicePanel({
  hasAttempt,
  onPaired,
}: {
  hasAttempt: boolean;
  onPaired: (examId: string) => void;
}) {
  const [info, setInfo] = useState<{
      paired: boolean;
      position?: number;
      label?: string;
    }>({ paired: false }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    void api("candidate/station-device")
      .then(setInfo)
      .catch((e) => setError(e.message));
  }, []);
  async function claim(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      code = String(new FormData(form).get("code") ?? "");
    setBusy(true);
    setError("");
    try {
      const result = await api("candidate/station-device/claim", {
        method: "POST",
        body: JSON.stringify({ code }),
      });
      setInfo(result);
      form.reset();
      onPaired(result.examId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="station-section" aria-label="This station browser">
      <h2>
        {info.paired
          ? `Paired station: Station ${info.position}`
          : "Station browser setup"}
      </h2>
      {info.paired && (
        <p>
          {info.label} · {info.position! % 2 ? "Procedure" : "Question"}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!hasAttempt && (
        <details>
          <summary>Pair this station browser</summary>
          <p>
            The invigilator enters the one-use station pairing code here before
            candidate sign-in.
          </p>
          <form onSubmit={claim}>
            <label>
              Station pairing code
              <input
                name="code"
                aria-label="Station pairing code"
                required
                minLength={43}
                maxLength={43}
                autoComplete="off"
                type="password"
              />
            </label>
            <button disabled={busy}>Pair station browser</button>
          </form>
        </details>
      )}
    </section>
  );
}
