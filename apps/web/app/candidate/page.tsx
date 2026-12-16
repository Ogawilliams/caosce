"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import {
  CandidateVault,
  CandidateDraft,
  candidateDraftMatches,
} from "../candidate-vault";
import { api, ApiError } from "../api";
import { AuthIntroduction } from "../auth-ui";
import { StationDevicePanel } from "../station-devices";
import { StationMovementGuide } from "../station-movement";
import type { StationMovement } from "../../../api/src/station-movement";
type Attempt = {
  attemptId: string;
  teamPlanId?: string | null;
  movement?: StationMovement;
  stationAccess?: {
    required: boolean;
    allowed: boolean;
    targetPosition: number | null;
    devicePosition: number | null;
  };
  version: number;
  phase: string;
  examination: { id: string; title: string };
  candidate: {
    fullName: string;
    examinationNumber: string;
    matricNumber?: string;
  };
  serverNow: string;
  remainingMs: number;
  deadline: string | null;
  response: string;
  progress: { total: number; completed: number };
  currentStation: {
    code: string;
    name: string;
    durationSeconds: number;
    stationType: string;
    responseMode?: "TEXT" | "NONE" | "MCQ";
    mcq?: {
      options: { id: string; label: string }[];
      maximumScore: number;
      additionalQuestions?: {
        id: string;
        prompt: string;
        options: { id: string; label: string }[];
        maximumScore: number;
      }[];
    };
    candidateInstructions?: string;
  } | null;
};
type Action = {
  action: "START" | "SAVE" | "FINISH";
  version: number;
  operationId: string;
  response?: string;
};
export default function CandidatePage() {
  const [pairingEnabled, setPairingEnabled] = useState(true);
  useEffect(() => {
    void api("candidate/access-policy")
      .then((p) => setPairingEnabled(p.browserPairingRequired))
      .catch(() => {});
  }, []);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [text, setText] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Action | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [online, setOnline] = useState(true);
  const [remaining, setRemaining] = useState(0);
  const vault = useRef<CandidateVault | null>(null),
    vaultGeneration = useRef(0);
  const [vaultReady, setVaultReady] = useState(false),
    [vaultBusy, setVaultBusy] = useState(false),
    [vaultError, setVaultError] = useState(""),
    [deviceNotice, setDeviceNotice] = useState("");
  async function persistAnswer(
    response: string,
    pendingSave: Action | null = null,
  ) {
    const a = current.current.attempt,
      opened = vault.current;
    if (!opened || !a?.deadline || !a.currentStation || a.phase !== "RUNNING")
      throw new Error("Unlock encrypted answer recovery before answering.");
    if (pendingSave && pendingSave.action !== "SAVE") return;
    const draft: CandidateDraft = {
      format: "CAOSCE_CANDIDATE_V1",
      origin: location.origin,
      attemptId: a.attemptId,
      stationCode: a.currentStation.code,
      deadline: a.deadline,
      version: pendingSave?.version ?? a.version,
      response,
      pending: pendingSave as CandidateDraft["pending"],
    };
    await opened.save(draft);
    setDeviceNotice("Answer saved encrypted on this device.");
  }
  function deviceFailure(e: unknown) {
    setVaultReady(false);
    setVaultError((e as Error).message);
    setDeviceNotice("Device saving needs attention. Keep this page open.");
  }
  function changeAnswer(value: string) {
    setText(value);
    setDirty(true);
    current.current.text = value;
    current.current.dirty = true;
    setDeviceNotice("Saving encrypted device copy...");
    void persistAnswer(value).catch(deviceFailure);
  }
  async function unlockRecovery(next: Attempt, code: string) {
    const token = ++vaultGeneration.current;
    const memory = current.current;
    setVaultBusy(true);
    setVaultReady(false);
    setVaultError("");
    try {
      vault.current?.lock();
      const opened = await CandidateVault.open(
        location.origin,
        next.attemptId,
        code,
      );
      const syncStart = performance.now();
      const latest = (await api("candidate/attempt")) as Attempt;
      if (latest.phase === "RUNNING")
        latest.remainingMs = Math.max(
          0,
          latest.remainingMs - (performance.now() - syncStart),
        );
      if (token !== vaultGeneration.current) {
        opened.lock();
        return;
      }
      apply(latest);
      if (latest.stationAccess?.allowed === false) {
        opened.lock();
        return;
      }
      vault.current = opened;
      const draft = await opened.load();
      if (
        memory.dirty &&
        !memory.pending &&
        memory.attempt?.attemptId === latest.attemptId &&
        memory.attempt.currentStation?.code === latest.currentStation?.code &&
        memory.attempt.deadline === latest.deadline &&
        latest.phase === "RUNNING" &&
        latest.remainingMs > 0
      ) {
        if (memory.attempt.version !== latest.version)
          throw new Error(
            "The server answer changed. Your unconfirmed answer remains in this tab. Choose Keep server answer or ask the invigilator.",
          );
        await opened.save({
          format: "CAOSCE_CANDIDATE_V1",
          origin: location.origin,
          attemptId: latest.attemptId,
          stationCode: latest.currentStation!.code,
          deadline: latest.deadline!,
          version: latest.version,
          response: memory.text,
          pending: null,
        });
        setText(memory.text);
        setDirty(true);
        setPending(null);
        current.current = {
          ...current.current,
          attempt: latest,
          text: memory.text,
          dirty: true,
          pending: null,
        };
        setDeviceNotice(
          "The answer in this tab is now saved encrypted on this device.",
        );
      } else if (draft) {
        const reason = candidateDraftMatches(draft, {
          origin: location.origin,
          attemptId: latest.attemptId,
          stationCode: latest.currentStation?.code ?? "",
          deadline: latest.deadline,
          version: latest.version,
          phase: latest.phase,
          remainingMs: latest.remainingMs,
        });
        if (reason) setDeviceNotice(reason);
        else if (!draft.pending && draft.response === latest.response) {
          await opened.clear();
          setDeviceNotice("The server already has this saved answer.");
        } else {
          setText(draft.response);
          setDirty(true);
          setPending(draft.pending);
          current.current = {
            ...current.current,
            attempt: latest,
            text: draft.response,
            dirty: true,
            pending: draft.pending,
          };
          setDeviceNotice(
            "Saved answer recovered. It will sync automatically while this station is open.",
          );
        }
      } else setDeviceNotice("Encrypted device saving is ready.");
      setVaultReady(true);
    } catch (e) {
      if (token === vaultGeneration.current) deviceFailure(e);
    } finally {
      if (token === vaultGeneration.current) setVaultBusy(false);
    }
  }
  async function unlock(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!attempt) return;
    const form = e.currentTarget,
      code = String(new FormData(form).get("unlockCode") ?? "");
    setVaultBusy(true);
    setVaultError("");
    try {
      const signedIn = await api("candidate/login", {
        method: "POST",
        body: JSON.stringify(
          !pairingEnabled || attempt.stationAccess?.required
            ? { matricNumber: code }
            : {
                examinationId: attempt.examination.id,
                examinationNumber: attempt.candidate.examinationNumber,
                accessCode: code,
              },
        ),
      });
      await unlockRecovery(attempt, signedIn.recoveryKey ?? code);
      form.reset();
    } catch (e) {
      deviceFailure(e);
      setVaultBusy(false);
    }
  }
  useEffect(
    () => () => {
      vaultGeneration.current++;
      vault.current?.lock();
    },
    [],
  );

  const timer = useRef({
    phase: "",
    milliseconds: 0,
    received: 0,
    receivedWall: 0,
  });
  const current = useRef({ attempt, text, dirty, busy, pending });
  current.current = { attempt, text, dirty, busy, pending };
  const loading = useRef(false);
  const epoch = useRef(0);
  const [initialized, setInitialized] = useState(false);
  function apply(next: Attempt) {
    if (next.stationAccess?.required && !next.stationAccess.allowed) {
      vault.current?.lock();
      vault.current = null;
      setVaultReady(false);
      setText("");
      setDirty(false);
      setPending(null);
      current.current.dirty = false;
      current.current.pending = null;
    }
    const previous = current.current;
    const sameStation =
      previous.attempt?.attemptId === next.attemptId &&
      previous.attempt?.currentStation?.code === next.currentStation?.code;
    if (!sameStation) {
      setPending(null);
      current.current.pending = null;
    }
    if (!sameStation || !previous.dirty) {
      setText(next.response);
      setDirty(false);
    }
    setAttempt(next);
    timer.current = {
      phase: next.phase,
      milliseconds: next.remainingMs,
      received: performance.now(),
      receivedWall: Date.now(),
    };
    setRemaining(next.remainingMs);
  }
  async function refresh(initial = false) {
    if (loading.current) return;
    loading.current = true;
    const generation = epoch.current;
    try {
      const sent = performance.now();
      const next = await api("candidate/attempt");
      if (next.phase === "RUNNING")
        next.remainingMs = Math.max(
          0,
          next.remainingMs - (performance.now() - sent),
        );
      setOnline(true);
      if (generation === epoch.current) apply(next);
      if (!initial) setError("");
      return next as Attempt;
    } catch (e) {
      if (generation !== epoch.current) return;
      if (e instanceof ApiError && e.status === 401) {
        vaultGeneration.current++;
        vault.current?.lock();
        vault.current = null;
        setVaultReady(false);
        setText("");
        setDirty(false);
        setPending(null);
        current.current.dirty = false;
        current.current.pending = null;
        setAttempt(null);
        if (!initial) setError(e.message);
      } else if (!initial) setError((e as Error).message);
    } finally {
      loading.current = false;
    }
  }
  useEffect(() => {
    setOnline(navigator.onLine);
    void refresh(true).finally(() => setInitialized(true));
    const connect = () => {
      setOnline(true);
      if (!current.current.busy) void refresh();
    };
    const disconnect = () => setOnline(false);
    window.addEventListener("online", connect);
    window.addEventListener("offline", disconnect);
    const poll = setInterval(() => {
      if (current.current.attempt && !current.current.busy && navigator.onLine)
        void refresh();
    }, 5000);
    const tick = setInterval(
      () =>
        setRemaining(
          Math.max(
            0,
            timer.current.milliseconds -
              (timer.current.phase === "RUNNING"
                ? Math.max(
                    performance.now() - timer.current.received,
                    Date.now() - timer.current.receivedWall,
                  )
                : 0),
          ),
        ),
      250,
    );
    const prevent = (e: BeforeUnloadEvent) => {
      if (current.current.dirty || current.current.pending) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", prevent);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
      window.removeEventListener("online", connect);
      window.removeEventListener("offline", disconnect);
      window.removeEventListener("beforeunload", prevent);
    };
  }, []);
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const signedIn = await api("candidate/login", {
        method: "POST",
        body: JSON.stringify({ matricNumber: data.get("matricNumber") }),
      });
      form.reset();
      setPending(null);
      setDirty(false);
      const next = await refresh();
      if (next) await unlockRecovery(next, signedIn.recoveryKey);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function send(body: Action) {
    setBusy(true);
    setPending(body);
    setError("");
    setNotice("");
    try {
      if (body.action === "SAVE") {
        if (!vaultReady) {
          setPending(null);
          setVaultError("Unlock saved answers before syncing.");
          return;
        }
        try {
          await persistAnswer(body.response ?? "", body);
        } catch (e) {
          setPending(null);
          deviceFailure(e);
          return;
        }
      }
      await api("candidate/attempt/action", {
        method: "POST",
        body: JSON.stringify(body),
      });
      setPending(null);
      if (body.action !== "START") {
        current.current.dirty = false;
        setDirty(false);
        try {
          await vault.current?.clear();
          setDeviceNotice("Answer confirmed by the server.");
        } catch (e) {
          deviceFailure(e);
        }
      }
      setNotice(
        body.action === "SAVE"
          ? "Response saved to the server."
          : body.action === "START"
            ? "Station started."
            : "Station response finalized.",
      );
      await refresh();
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) {
        setPending(null);
        const previous = current.current.attempt;
        const latest = await refresh();
        if (
          e.status === 409 &&
          latest?.phase === "RUNNING" &&
          latest.currentStation?.code === previous?.currentStation?.code
        ) {
          setVaultReady(false);
          setVaultError(
            "The server answer changed. Automatic syncing has stopped to protect both copies. Unlock again to review the saved copy, or keep the server answer.",
          );
        }
      }
      if (!(e instanceof ApiError)) setOnline(false);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function act(action: Action["action"]) {
    if (!attempt || pending) return;
    if (
      action === "FINISH" &&
      !window.confirm(
        "Finish this station and finalize its response? You cannot return to change it.",
      )
    )
      return;
    void send({
      action,
      version: attempt.version,
      operationId: crypto.randomUUID(),
      ...(action === "START" ? {} : { response: text }),
    });
  }
  async function keepServerAnswer() {
    if (
      !window.confirm(
        "Discard this tab's unconfirmed answer and keep the answer already saved on the server?",
      )
    )
      return;
    setVaultBusy(true);
    try {
      const latest = (await api("candidate/attempt")) as Attempt;
      if (latest.attemptId !== current.current.attempt?.attemptId)
        throw new Error("Candidate attempt changed. Sign in again.");
      await vault.current?.clear();
      current.current.dirty = false;
      current.current.pending = null;
      setDirty(false);
      setPending(null);
      setText(latest.response);
      apply(latest);
      setVaultReady(!!vault.current);
      setVaultError("");
      setDeviceNotice(
        "Kept the server answer. The conflicting local copy was cleared.",
      );
    } catch (e) {
      deviceFailure(e);
    } finally {
      setVaultBusy(false);
    }
  }
  async function logout() {
    if (
      (dirty || pending) &&
      !window.confirm(
        "Unsaved or unconfirmed response entries remain in this tab. Sign out anyway?",
      )
    )
      return;
    setBusy(true);
    try {
      await api("candidate/logout", { method: "POST" });
      epoch.current++;
      vaultGeneration.current++;
      vault.current?.lock();
      vault.current = null;
      setVaultReady(false);
      setVaultError("");
      setDeviceNotice("");
      setAttempt(null);
      setText("");
      setDirty(false);
      setPending(null);
      setNotice("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const automatic = useRef<() => void>(() => {});
  automatic.current = () => {
    const v = current.current;
    if (!v.attempt || v.busy || !navigator.onLine || !vaultReady || vaultBusy)
      return;
    if (v.pending) {
      void send(v.pending);
      return;
    }
    const elapsed = Math.max(
      performance.now() - timer.current.received,
      Date.now() - timer.current.receivedWall,
    );
    if (
      v.attempt.phase === "RUNNING" &&
      timer.current.milliseconds > elapsed &&
      v.dirty
    )
      void send({
        action: "SAVE",
        version: v.attempt.version,
        operationId: crypto.randomUUID(),
        response: v.text,
      });
  };
  useEffect(() => {
    const tick = setInterval(() => automatic.current(), 2000);
    return () => clearInterval(tick);
  }, []);
  useEffect(() => {
    if (
      attempt?.phase === "RUNNING" &&
      remaining <= 0 &&
      !busy &&
      navigator.onLine
    )
      void refresh();
  }, [remaining <= 0, attempt?.phase, busy]);
  useEffect(() => {
    if (!attempt || ["FINISHED", "CANCELLED"].includes(attempt.phase)) return;
    const block = (e: Event) => e.preventDefault();
    const keys = (e: KeyboardEvent) => {
      if (
        ((e.ctrlKey || e.metaKey) &&
          ["c", "v", "x"].includes(e.key.toLowerCase())) ||
        (e.altKey && e.key === "ArrowLeft")
      )
        e.preventDefault();
    };
    const hidden = () => {
      if (document.hidden)
        setNotice(
          "Return to the examination screen. The station timer continues while this tab is hidden.",
        );
    };
    for (const event of ["contextmenu", "copy", "cut", "paste", "drop"])
      document.addEventListener(event, block);
    document.addEventListener("keydown", keys);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      for (const event of ["contextmenu", "copy", "cut", "paste", "drop"])
        document.removeEventListener(event, block);
      document.removeEventListener("keydown", keys);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [attempt?.attemptId, attempt?.phase]);
  const seconds = Math.ceil(remaining / 1000);
  const running =
    attempt?.phase === "RUNNING" && remaining > 0 && vaultReady && !vaultBusy;
  return (
    <div
      className={`shell candidate-shell ${!attempt ? "auth-shell candidate-auth" : ""}`}
    >
      <aside>
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            C
          </span>
          <span>CAOSCE</span>
        </div>
        <p>NURSING &amp; MIDWIFERY</p>
        {!attempt && <AuthIntroduction candidate />}
        <small>6 stations · 10 minutes each · 60 minutes</small>
      </aside>
      <main id="main-content" tabIndex={-1}>
        <header className={!attempt ? "auth-candidate-header" : undefined}>
          <h1>Candidate examination</h1>
          {attempt && (
            <button disabled={busy} onClick={() => void logout()}>
              Candidate sign out
            </button>
          )}
        </header>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        {!online && (
          <p role="alert" className="error">
            Connection interrupted. The server timer continues. Keep this tab
            open; responses need server confirmation before time expires.
          </p>
        )}
        {pairingEnabled && (
          <StationDevicePanel hasAttempt={!!attempt} onPaired={() => {}} />
        )}
        {!attempt ? (
          <section className="login auth-card">
            <div className="auth-emblem" aria-hidden="true">
              →
            </div>
            <p className="eyebrow">CANDIDATE ACCESS</p>
            <h2>Candidate access</h2>
            <p>Enter your matric number to access your examination.</p>
            <form onSubmit={login}>
              <label>
                Matric number
                <input
                  name="matricNumber"
                  required
                  maxLength={100}
                  autoComplete="username"
                  autoCapitalize="characters"
                  spellCheck={false}
                  disabled={busy || !initialized}
                  placeholder="Enter your matric number"
                />
              </label>
              <button
                className="primary auth-submit"
                disabled={busy || !online || !initialized}
              >
                Enter examination
              </button>
            </form>
            <p className="auth-help">
              Your active examination is selected automatically. If you cannot
              sign in, ask the administrator to check your admission.
            </p>
          </section>
        ) : (
          <>
            <section>
              <h2>{attempt.examination.title}</h2>
              <p>
                {attempt.candidate.fullName} ·{" "}
                {attempt.candidate.examinationNumber}
              </p>
              <p>
                {attempt.progress.completed} of {attempt.progress.total}{" "}
                stations finalized · {attempt.phase}
              </p>
              <p className="muted">
                Candidate responses are separate from examiner marks. Final
                results are not shown here.
              </p>
            </section>
            {attempt.movement && (
              <StationMovementGuide
                movement={attempt.movement}
                phase={attempt.phase}
                expired={attempt.phase === "RUNNING" && remaining <= 0}
                completed={attempt.progress.completed}
              />
            )}
            {attempt.stationAccess?.allowed !== false &&
              !["FINISHED", "CANCELLED"].includes(attempt.phase) && (
                <section
                  className="station-section"
                  aria-label="Encrypted candidate recovery"
                >
                  <h2>Saved answer recovery</h2>
                  {vaultError && (
                    <p className="error" role="alert">
                      {vaultError}
                    </p>
                  )}
                  {vaultError && vault.current && (
                    <button
                      type="button"
                      disabled={vaultBusy || busy || !online}
                      onClick={() => void keepServerAnswer()}
                    >
                      Keep server answer
                    </button>
                  )}
                  {vaultBusy ? (
                    <p role="status">Preparing encrypted device saving...</p>
                  ) : !vaultReady ? (
                    <>
                      <p>
                        {!pairingEnabled || attempt.stationAccess?.required
                          ? "Enter your matric number"
                          : "Enter your private access code"}{" "}
                        to unlock your encrypted saved answers. The exam timer
                        continues; an expired station cannot be restored.
                      </p>
                      <form onSubmit={unlock}>
                        <label>
                          {!pairingEnabled || attempt.stationAccess?.required
                            ? "Matric number"
                            : "Recovery private access code"}
                          <input
                            aria-label={
                              !pairingEnabled || attempt.stationAccess?.required
                                ? "Matric number"
                                : "Recovery private access code"
                            }
                            name="unlockCode"
                            type={
                              !pairingEnabled || attempt.stationAccess?.required
                                ? "text"
                                : "password"
                            }
                            required
                            autoComplete="off"
                            maxLength={128}
                          />
                        </label>
                        <button disabled={busy || !online}>
                          Unlock saved answers
                        </button>
                      </form>
                    </>
                  ) : null}
                  {deviceNotice && <p role="status">{deviceNotice}</p>}
                </section>
              )}
            {attempt.stationAccess?.allowed === false ? (
              <section
                className="station-section"
                aria-label="Station hand-off"
              >
                <p
                  role="timer"
                  aria-label="Station time remaining"
                  className="candidate-timer"
                >
                  {Math.floor(seconds / 60)
                    .toString()
                    .padStart(2, "0")}
                  :{(seconds % 60).toString().padStart(2, "0")} remaining
                </p>
                <h2>
                  {attempt.stationAccess.targetPosition &&
                  attempt.stationAccess.devicePosition &&
                  attempt.stationAccess.targetPosition !==
                    attempt.stationAccess.devicePosition
                    ? `Move to Station ${attempt.stationAccess.targetPosition}`
                    : "Ask the invigilator to check station pairing"}
                </h2>
                <p>
                  This browser cannot display or accept answers for your current
                  station. Your exam timer continues. Sign out here, move to the
                  assigned station laptop and sign in with your matric number.
                </p>
                <button
                  disabled={busy || !online}
                  onClick={() => void logout()}
                >
                  Sign out for next candidate
                </button>
              </section>
            ) : attempt.currentStation &&
              !["FINISHED", "CANCELLED"].includes(attempt.phase) ? (
              <section className="station-section">
                <h2>
                  {attempt.currentStation.code} · {attempt.currentStation.name}
                </h2>
                <p>
                  Station duration: 10 minutes. Odd stations are Procedure; even
                  stations are Question.
                </p>
                {attempt.phase === "READY" ? (
                  <>
                    <p>
                      {attempt.teamPlanId
                        ? "Your team is waiting for the administrator to start all six candidates together. Keep this page open and prepare encrypted device saving. The timer starts automatically."
                        : "Instructions appear when you start. The server starts the clock immediately."}
                    </p>
                    {!attempt.teamPlanId && (
                      <button
                        className="primary"
                        disabled={
                          busy ||
                          !!pending ||
                          !online ||
                          !vaultReady ||
                          vaultBusy
                        }
                        onClick={() => act("START")}
                      >
                        Start station
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <p
                      role="timer"
                      aria-label="Station time remaining"
                      className="candidate-timer"
                    >
                      {Math.floor(seconds / 60)
                        .toString()
                        .padStart(2, "0")}
                      :{(seconds % 60).toString().padStart(2, "0")}{" "}
                      {attempt.phase === "PAUSED" ? "· Paused" : "remaining"}
                    </p>
                    {!(attempt.phase === "RUNNING" && remaining <= 0) && (
                      <>
                        <h3>
                          {attempt.currentStation.stationType === "QUESTION"
                            ? "Question prompt and instructions"
                            : "Candidate instructions"}
                        </h3>
                        <p className="instructions">
                          {attempt.currentStation.candidateInstructions}
                        </p>
                        {attempt.currentStation.stationType === "REST" ? (
                          <p>
                            This is a rest station. It finishes automatically
                            when the server timer expires.
                          </p>
                        ) : attempt.currentStation.responseMode === "NONE" ? (
                          <>
                            <p>
                              This is a Procedure station. Perform the procedure
                              as instructed. Your examiner grades it using a
                              checklist; there is no written answer to enter.
                            </p>
                          </>
                        ) : attempt.currentStation.mcq ? (
                          <>
                            {(() => {
                              const key = attempt.currentStation!.mcq!;
                              const extras = key.additionalQuestions ?? [];
                              let answers: Record<string, string> = {};
                              if (extras.length) {
                                try {
                                  answers = text ? JSON.parse(text) : {};
                                } catch {
                                  answers = {};
                                }
                              } else answers = { Q1: text };
                              const questions = [
                                { id: "Q1", prompt: "", options: key.options },
                                ...extras,
                              ];
                              return questions.map((q, i) => (
                                <fieldset
                                  key={q.id}
                                  disabled={!running || busy || !!pending}
                                >
                                  <legend>
                                    {extras.length
                                      ? `Question ${i + 1}`
                                      : "Select one answer"}
                                  </legend>
                                  {q.prompt && (
                                    <p className="instructions">{q.prompt}</p>
                                  )}
                                  {q.options.map((o) => (
                                    <label className="checkbox" key={o.id}>
                                      <input
                                        type="radio"
                                        name={`mcqAnswer-${q.id}`}
                                        aria-label={
                                          i === 0
                                            ? `Choice ${o.id}: ${o.label}`
                                            : `Question ${i + 1} choice ${o.id}: ${o.label}`
                                        }
                                        checked={answers[q.id] === o.id}
                                        onChange={() =>
                                          changeAnswer(
                                            extras.length
                                              ? JSON.stringify({
                                                  ...answers,
                                                  [q.id]: o.id,
                                                })
                                              : o.id,
                                          )
                                        }
                                      />
                                      {o.id}. {o.label}
                                    </label>
                                  ))}
                                </fieldset>
                              ));
                            })()}
                            <div className="actions">
                              <button
                                disabled={
                                  !running || busy || !!pending || !online
                                }
                                onClick={() => act("SAVE")}
                              >
                                Save selected answer
                              </button>
                            </div>
                          </>
                        ) : (
                          <>
                            <label>
                              Station response
                              <textarea
                                aria-label="Station response"
                                rows={8}
                                maxLength={8000}
                                value={text}
                                disabled={!running || busy || !!pending}
                                onChange={(e) => {
                                  changeAnswer(e.target.value);
                                }}
                              />
                            </label>
                            <div className="actions">
                              <button
                                disabled={
                                  !running || busy || !!pending || !online
                                }
                                onClick={() => act("SAVE")}
                              >
                                Save station response
                              </button>
                            </div>
                          </>
                        )}
                        {attempt.phase === "PAUSED" && (
                          <p className="notice">
                            Your station is paused. Ask the invigilator to
                            resume it.
                          </p>
                        )}
                      </>
                    )}
                    {attempt.phase === "RUNNING" && remaining <= 0 && (
                      <p className="notice">
                        Time is up. This station is locked. Follow the movement
                        instructions above. Reconnecting automatically; previous
                        stations cannot be reopened.
                      </p>
                    )}
                  </>
                )}
              </section>
            ) : (
              <section>
                <h2>
                  {attempt.phase === "CANCELLED"
                    ? "Attempt cancelled"
                    : "Stations complete"}
                </h2>
                <p>
                  Your finalized responses are stored on the server. Contact the
                  invigilator for further instructions.
                </p>
              </section>
            )}
            <section className="station-section">
              <div className="actions">
                <button disabled={busy} onClick={() => void refresh()}>
                  Refresh candidate status
                </button>
                {pending && (
                  <button
                    disabled={busy || !online}
                    onClick={() => void send(pending)}
                  >
                    Retry candidate action
                  </button>
                )}
              </div>
              <p role="status" className="muted">
                {pending
                  ? "Action not confirmed. Retry the same action when connected."
                  : dirty
                    ? "Response changes are not yet saved to the server."
                    : "Showing the last confirmed server response."}
              </p>
              <p className="muted">
                Answers save automatically. Check for server confirmation;
                encrypted device copies can recover only before the station
                expires. Signing out does not pause a running timer.
              </p>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
