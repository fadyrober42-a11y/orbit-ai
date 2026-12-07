"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "@/lib/client";
import { AuthFrame } from "../auth-frame";

export function RecoveryOptions({ emailEnabled, googleEnabled }: { emailEnabled: boolean; googleEnabled: boolean }) {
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
      <h1 id="auth-heading">{sent ? "Check your inbox" : "Recover your account"}</h1>
      {sent && <p className="auth-summary" role="status">If this email is registered with Orbit, a reset link will arrive shortly. Check your spam folder too.</p>}
      {googleEnabled && !sent && (
        <div className="recovery-primary">
          <p>Choose the same Google account you registered with. Orbit will let you set a new password after Google verifies your identity.</p>
          <button className="btn primary orbit-submit" type="button" disabled={!ready || openingGoogle} onClick={recoverWithGoogle}>
            {openingGoogle ? "Opening Google…" : "Recover with Google"}
          </button>
          {googleError && <p className="error" role="alert">{googleError}</p>}
        </div>
      )}
      {emailEnabled && !sent && (
        <form className="orbit-form recovery-option" method="post" onSubmit={submit}>
          <label>Reset by email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn" type="submit" disabled={!ready || busy}>{busy ? "Requesting…" : "Send reset link"}</button>
        </form>
      )}
      {!emailEnabled && !sent && <p className="note recovery-option">Email reset is unavailable until Orbit’s email sender is connected.</p>}
      <p className="auth-switch"><Link href="/login">Back to sign in</Link>{" · "}<Link href="/try">Try the AI chat</Link></p>
    </AuthFrame>
  );
}
