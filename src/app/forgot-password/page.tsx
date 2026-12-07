"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "@/lib/client";
import { AuthFrame } from "../auth-frame";

export default function ForgotPassword() {
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("google") === "failed") {
      setGoogleError("Google couldn’t verify a matching Orbit account. Use the same Google email you registered with.");
    }
    setReady(true);
  }, []);

  async function recoverWithGoogle() {
    setGoogleError("");
    setOpeningGoogle(true);
    try {
      const { url } = await api<{ url: string }>("/api/auth/google-recovery", { method: "POST", body: {} });
      window.location.assign(url);
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : "Could not open Google.");
      setOpeningGoogle(false);
    }
  }
  const [sent, setSent] = useState(false);
  const [googleError, setGoogleError] = useState("");
  const [openingGoogle, setOpeningGoogle] = useState(false);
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
      <div className="recovery-option">
        <button className="btn" type="button" disabled={!ready || openingGoogle} onClick={recoverWithGoogle}>
          {openingGoogle ? "Opening Google…" : "Recover with Google"}
        </button>
        <p className="note">Use the same Gmail or Google Workspace address you used for Orbit.</p>
        {googleError && <p className="error" role="alert">{googleError}</p>}
      </div>
      <p className="auth-switch"><Link href="/login">Back to sign in</Link></p>
    </AuthFrame>
  );
}
