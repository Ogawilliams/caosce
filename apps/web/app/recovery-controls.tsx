"use client";
import { useState } from "react";
import {
  decryptDraft,
  encryptDraft,
  MAX_RECOVERY_BYTES,
  RecoveryDraft,
} from "./draft-recovery";

export function RecoveryControls({
  draft,
  disabled,
  onBusy,
  onRestore,
}: {
  draft: RecoveryDraft;
  disabled: boolean;
  onBusy: (busy: boolean) => void;
  onRestore: (draft: RecoveryDraft) => Promise<void>;
}) {
  const [password, setPassword] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function run(restore: boolean) {
    setError("");
    setMessage("");
    onBusy(true);
    try {
      if (password.length < 12 || password.length > 200)
        throw new Error(
          "Use a recovery password between 12 and 200 characters.",
        );
      if (restore) {
        if (!file) throw new Error("Choose a recovery file first.");
        if (file.size > MAX_RECOVERY_BYTES)
          throw new Error("Recovery file is too large.");
        const recovered = await decryptDraft(await file.text(), password);
        if (
          !window.confirm(
            "Restore this recovery copy into the form? Review the entries before saving or retrying. Nothing will be sent automatically.",
          )
        )
          return;
        await onRestore(recovered);
        setMessage(
          "Recovery copy restored. Review the entries, then save or retry the original request.",
        );
      } else {
        const encrypted = await encryptDraft(draft, password);
        const url = URL.createObjectURL(
          new Blob([encrypted], { type: "application/octet-stream" }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = `caosce-draft-${crypto.randomUUID()}.caosce`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        setMessage(
          "Encrypted recovery download requested. Check that the file was saved. This does not save to the server.",
        );
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPassword("");
      onBusy(false);
    }
  }
  return (
    <section className="station-section" aria-label="Offline draft recovery">
      <h3>Protect a draft during a connection problem</h3>
      <p>
        Download a password-protected copy of the entries currently in this
        form. This works while this screen stays open, even without Wi-Fi. Make
        a new copy after further changes.
      </p>
      <p className="muted">
        Keep the file and its password safe. The password cannot be reset. To
        restore later, sign in online with the same account, select this station
        and candidate, then choose the file below. Recovery never submits marks
        automatically.
      </p>
      <label>
        Recovery password (at least 12 characters)
        <input
          type="password"
          aria-label="Recovery password"
          autoComplete="off"
          minLength={12}
          maxLength={200}
          value={password}
          disabled={disabled}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <label>
        Encrypted recovery file
        <input
          type="file"
          aria-label="Encrypted recovery file"
          accept=".caosce"
          disabled={disabled}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </label>
      <div className="actions">
        <button
          type="button"
          disabled={disabled}
          onClick={() => void run(false)}
        >
          Download encrypted draft
        </button>
        <button
          type="button"
          disabled={disabled || !file}
          onClick={() => void run(true)}
        >
          Restore encrypted draft
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
      <p className="muted">
        Recovery files stay on your device until you delete them. Remove
        obsolete copies after confirming the server save. Downloaded files do
        not update automatically. Automatic device saving is available above;
        full offline application reopening is still pending.
      </p>
    </section>
  );
}
