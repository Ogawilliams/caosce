"use client";
import { MutableRefObject, useEffect, useRef, useState } from "react";
import { DeviceVault } from "./device-vault";
import { RecoveryDraft } from "./draft-recovery";

export type DeviceController = {
  scope: string;
  persist: (draft: RecoveryDraft) => Promise<void>;
  confirmed: () => Promise<void>;
};
export function AutomaticDrafts(props: {
  draft: RecoveryDraft;
  dirty: boolean;
  syncBlocked: boolean;
  busy: boolean;
  controller: MutableRefObject<DeviceController | null>;
  onRestore: (draft: RecoveryDraft) => Promise<void>;
  onSync: () => void;
  criteria: { id: string; label: string }[];
}) {
  const [password, setPassword] = useState("");
  const [vault, setVault] = useState<DeviceVault | null>(null);
  const [local, setLocal] = useState<RecoveryDraft | null>(null);
  const [review, setReview] = useState(false);
  const [working, setWorking] = useState(false);
  const [status, setStatus] = useState(
    "Automatic device saving is off. Enable it before working through a connection problem.",
  );
  const [error, setError] = useState("");
  const [sync, setSync] = useState(true);
  const [connection, setConnection] = useState(0);
  const latest = useRef(props);
  latest.current = props;
  const alive = useRef(true);
  const attempted = useRef("");
  const scope = `${props.draft.stationId}/${props.draft.candidateId}`;
  const snapshot = JSON.stringify({ ...props.draft, savedAt: "" });
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const syncKey = JSON.stringify({
    scores: props.draft.scores,
    comment: props.draft.comment,
    version: props.draft.version,
    stationVersion: props.draft.stationVersion,
  });
  const syncKeyRef = useRef(syncKey);
  syncKeyRef.current = syncKey;
  useEffect(() => {
    const online = () => {
      attempted.current = "";
      setConnection((v) => v + 1);
    };
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("online", online);
    };
  }, []);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!vault || review || working) return;
    const controller: DeviceController = {
      scope,
      async persist(draft) {
        if (alive.current)
          setStatus("Saving encrypted entries on this device…");
        try {
          await vault.save(draft);
          if (alive.current) {
            setLocal(draft);
            setStatus(
              "Saved securely on this device. Server confirmation is still required.",
            );
            setError("");
          }
        } catch (e) {
          if (alive.current) setError((e as Error).message);
          throw e;
        }
      },
      async confirmed() {
        try {
          await vault.clear();
          if (alive.current) {
            setLocal(null);
            setStatus(
              "Server save confirmed. The device draft has been cleared.",
            );
          }
        } catch (e) {
          if (alive.current)
            setError(
              `The server save succeeded, but device cleanup failed. ${(e as Error).message}`,
            );
        }
      },
    };
    props.controller.current = controller;
    return () => {
      if (props.controller.current === controller)
        props.controller.current = null;
    };
  }, [vault, review, working, scope, props.controller]);
  useEffect(
    () => () => {
      vault?.lock();
    },
    [vault],
  );
  useEffect(() => {
    if (
      !vault ||
      review ||
      props.busy ||
      working ||
      (!props.dirty && !props.draft.pending)
    )
      return;
    const draft = props.draft;
    const controller = props.controller.current;
    if (!controller || controller.scope !== scope) return;
    setStatus("Saving encrypted entries on this device…");
    const timer = setTimeout(async () => {
      try {
        await controller.persist(draft);
        if (
          !alive.current ||
          snapshotRef.current !== snapshot ||
          latest.current.controller.current !== controller
        )
          return;
        if (
          sync &&
          !latest.current.syncBlocked &&
          navigator.onLine &&
          !latest.current.busy &&
          !draft.pending?.submit &&
          attempted.current !== syncKeyRef.current
        ) {
          attempted.current = syncKeyRef.current;
          latest.current.onSync();
        }
      } catch {
        /* Keep the unsaved warning and visible storage error. Never sync a failed local write. */
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [
    snapshot,
    props.dirty,
    props.busy,
    vault,
    review,
    working,
    sync,
    connection,
    scope,
    props.controller,
  ]);
  async function unlock(create: boolean) {
    setWorking(true);
    setError("");
    try {
      const opened = await DeviceVault.open(
        latest.current.draft,
        password,
        create,
      );
      try {
        const saved = await opened.load();
        if (!alive.current) {
          opened.lock();
          return;
        }
        setVault(opened);
        setLocal(saved);
        setReview(!!saved);
        setStatus(
          saved
            ? "A device draft is waiting for review. Automatic saving is paused until you restore or delete it."
            : "Device saving is unlocked for this assessment.",
        );
      } catch {
        opened.lock();
        throw new Error(
          "The device draft is damaged or could not be read. Keep it and use your recovery file if available.",
        );
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPassword("");
      setWorking(false);
    }
  }
  async function restore() {
    if (
      !local ||
      !window.confirm(
        "Restore the device draft? The server will be checked first. Review the entries before continuing. An uncertain submission will still require an explicit retry.",
      )
    )
      return;
    setWorking(true);
    setError("");
    try {
      await props.onRestore(local);
      setSync(false);
      attempted.current = syncKeyRef.current;
      setReview(false);
      setStatus(
        "Device draft restored. Review the entries before saving. New edits will sync automatically when enabled.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  async function remove() {
    if (
      !vault ||
      !window.confirm(
        "Delete this encrypted device copy and its password setup? Unsent work in this copy will be lost. Server records will not change.",
      )
    )
      return;
    setWorking(true);
    props.controller.current = null;
    try {
      await vault.forget();
      props.controller.current = null;
      setVault(null);
      setLocal(null);
      setReview(false);
      setError("");
      setStatus("Device copy deleted. Automatic device saving is off.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  return (
    <section className="station-section" aria-label="Automatic draft saving">
      <h3>Automatic draft saving on this device</h3>
      <p>
        Enable encrypted saving for this assessment with a separate device
        password. Keep the password safe: you will need it after a refresh or
        sign-out. It cannot be reset.
      </p>
      <p role="status" className="notice">
        {status}
      </p>
      {props.syncBlocked && (
        <p role="alert" className="error">
          Automatic syncing is paused because the server rejected a save. Keep
          the device copy and review the server message before reloading or
          retrying.
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!vault ? (
        <>
          <label>
            Device draft password
            <input
              aria-label="Device draft password"
              type="password"
              autoComplete="off"
              minLength={12}
              maxLength={200}
              value={password}
              disabled={working || props.busy}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <div className="actions">
            <button
              type="button"
              disabled={working || props.busy}
              onClick={() => void unlock(true)}
            >
              Enable automatic draft saving
            </button>
            <button
              type="button"
              disabled={working || props.busy}
              onClick={() => void unlock(false)}
            >
              Unlock device draft
            </button>
          </div>
        </>
      ) : (
        <>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={sync}
              disabled={working || props.busy || review}
              onChange={(e) => {
                setSync(e.target.checked);
                attempted.current = "";
              }}
            />
            Sync drafts automatically when connected
          </label>
          <p className="muted">
            Draft syncing never submits an assessment. Submission and retrying
            an uncertain submission require your action.
          </p>
          {review && local && (
            <>
              <details>
                <summary>Review entries saved on this device</summary>
                <p>
                  Device copy: {new Date(local.savedAt).toLocaleString()} ·
                  Server revision at capture: {local.version}
                </p>
                <ul>
                  {Object.entries(
                    local.pending
                      ? Object.fromEntries(
                          local.pending.body.scores.map((s) => [
                            s.criterionId,
                            String(s.score),
                          ]),
                        )
                      : local.scores,
                  ).map(([id, value]) => (
                    <li key={id}>
                      {props.criteria.find((c) => c.id === id)?.label ??
                        "Criterion from an earlier checklist"}
                      : {value || "Not scored"}
                    </li>
                  ))}
                </ul>
                <p className="instructions">
                  {local.pending?.body.comment ?? local.comment}
                </p>
              </details>
              <button
                type="button"
                disabled={working || props.busy}
                onClick={() => void restore()}
              >
                Restore device draft for review
              </button>
            </>
          )}
          <div className="actions">
            <button
              type="button"
              disabled={working || props.busy}
              onClick={() => {
                vault.lock();
                props.controller.current = null;
                setVault(null);
                setLocal(null);
                setReview(false);
                setStatus(
                  "Device copy locked. Unlock it again to continue automatic saving.",
                );
              }}
            >
              Lock device drafts
            </button>
            <button
              type="button"
              disabled={working || props.busy}
              onClick={() => void remove()}
            >
              Delete device copy
            </button>
          </div>
        </>
      )}
      <p className="muted">
        Wait for “Saved securely on this device” before leaving during an
        outage. Browser storage can be cleared or evicted; keep recovery files
        for important work. The application still needs a connection to reopen
        and validate a recovered draft. Keys are locked when you leave this
        assessment or sign out.
      </p>
    </section>
  );
}
