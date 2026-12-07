"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "@/lib/client";
import { AuthFrame } from "../auth-frame";

export default function ForgotPassword() {
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/forgot-password", { method: "POST", body: { email: new FormData(event.currentTarget).get("email") } });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request a reset link.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame>
      <h1 id="auth-heading">{sent ? "Check your inbox" : "Forgot password?"}</h1>
      {sent ? <p className="auth-summary" role="status">If this email is registered with Orbit, a reset link will arrive shortly. Check your spam folder too.</p> : (
        <>
          <p className="auth-summary">Enter your Orbit email address to request a reset link.</p>
          <form className="orbit-form" method="post" onSubmit={submit}>
            <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="btn primary orbit-submit" type="submit" disabled={!ready || busy}>{busy ? "Requesting…" : "Send reset link"}</button>
          </form>
        </>
      )}
      <p className="auth-switch"><Link href="/login">Back to sign in</Link></p>
    </AuthFrame>
  );
}
