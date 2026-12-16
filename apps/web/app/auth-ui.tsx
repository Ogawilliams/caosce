"use client";
import { FormEvent, ReactNode, useState } from "react";

export function AuthIntroduction({
  candidate = false,
}: {
  candidate?: boolean;
}) {
  return (
    <div className="auth-introduction">
      <span className="auth-kicker">
        {candidate ? "CANDIDATE PORTAL" : "EXAMINATION MANAGEMENT"}
      </span>
      <h2>
        {candidate
          ? "Your next step starts here."
          : "A clear view. A confident examination."}
      </h2>
      <p>
        {candidate
          ? "Take a moment to settle in. Your invigilator will help you get ready before your examination begins."
          : "One workspace for the people, stations and results behind every Nursing and Midwifery examination."}
      </p>
      <div className="auth-features">
        {(candidate
          ? ["6 stations", "10 minutes per station", "60 minutes in total"]
          : [
              "Plan examinations and configure stations",
              "Assess procedures with clear checklists",
              "Bring candidate results together",
            ]
        ).map((text, i) => (
          <div key={text}>
            <span aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
            {text}
          </div>
        ))}
      </div>
      <p className="auth-caption">CAOSCE · Nursing &amp; Midwifery</p>
    </div>
  );
}
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="shell auth-shell">
      <aside>
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            C
          </span>
          <span>CAOSCE</span>
        </div>
        <p>NURSING &amp; MIDWIFERY</p>
        <AuthIntroduction />
      </aside>
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
export function SecretInput({
  name,
  label,
  maxLength,
  autoComplete,
  disabled,
}: {
  name: string;
  label: string;
  maxLength: number;
  autoComplete: string;
  disabled?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="auth-secret">
      <label>
        {label}
        <input
          name={name}
          type={visible ? "text" : "password"}
          required
          maxLength={maxLength}
          autoComplete={autoComplete}
          disabled={disabled}
        />
      </label>
      <button
        type="button"
        className="auth-reveal"
        aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
        aria-pressed={visible}
        disabled={disabled}
        onClick={() => setVisible(!visible)}
      >
        {visible ? "Hide" : "Show"}
      </button>
    </div>
  );
}
export function StaffLogin({
  onSubmit,
  busy,
  error,
}: {
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  busy: boolean;
  error: string;
}) {
  return (
    <section className="login auth-card">
      <div className="auth-emblem" aria-hidden="true">
        ↗
      </div>
      <p className="eyebrow">STAFF ACCESS</p>
      <h1>Welcome back</h1>
      <p className="auth-description">Sign in to your examination workspace.</p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <form onSubmit={onSubmit} aria-busy={busy}>
        <label>
          Username
          <input
            name="username"
            autoComplete="username"
            required
            maxLength={100}
            disabled={busy}
            placeholder="Enter your username"
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        <SecretInput
          name="password"
          label="Password"
          maxLength={256}
          autoComplete="current-password"
          disabled={busy}
        />
        <button className="primary auth-submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in securely"}
        </button>
      </form>
      <p className="auth-help">
        Need access or help signing in? Contact your examination administrator.
      </p>
      <p className="auth-footnote">
        For authorised administrators and examiners.
      </p>
    </section>
  );
}
