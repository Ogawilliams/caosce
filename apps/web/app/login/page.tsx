"use client";
import { FormEvent, useState } from "react";
import { api } from "../api";
import { AuthFrame, StaffLogin } from "../auth-ui";
export default function LoginPage() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      await api("auth/login", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(data)),
      });
      window.location.assign("/");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <AuthFrame>
      <StaffLogin onSubmit={login} busy={busy} error={error} />
    </AuthFrame>
  );
}
