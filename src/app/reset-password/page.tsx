"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/client";
import { AuthFrame } from "../auth-frame";

export default function ResetPassword() {
  const resetToken = useRef<string | undefined>(undefined);
  const [google, setGoogle] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (window.location.hash) {
      resetToken.current = window.location.hash.slice(1);
      window.history.replaceState(window.history.state, "", "/reset-password");
    }
    setGoogle(new URLSearchParams(window.location.search).get("google") === "verified");
    setReady(true);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (!resetToken.current && !google)) return;
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password"));
    if (password !== data.get("confirmPassword")) {
      setError("The passwords don’t match.");
      return;
    }
    if (new TextEncoder().encode(password).length > 72) {
      setError("Choose a password of 72 bytes or fewer. Some characters use more than one byte.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/reset-password", { method: "POST", body: { token: resetToken.current, password } });
      resetToken.current = undefined;
      setGoogle(false);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset your password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame>
      <h1 id="auth-heading">{saved ? "Password changed" : "Choose a new password"}</h1>
      {saved && <p className="auth-summary" role="status">Sign in with your new password.</p>}
      {ready && !saved && !resetToken.current && !google && <p className="auth-summary">Open the link in your reset email or <Link href="/forgot-password">request a new link</Link>.</p>}
      {ready && !saved && (resetToken.current || google) && (
        <form className="orbit-form" method="post" onSubmit={submit}>
          <label>New password<input name="password" autoComplete="new-password" type="password" minLength={10} required /></label>
          <label>Confirm new password<input name="confirmPassword" autoComplete="new-password" type="password" minLength={10} required /></label>
          <p className="note">Use at least 10 characters.</p>
          {error && <p role="alert" className="error">{error} <Link href="/forgot-password">Get a new link</Link></p>}
          <button className="btn primary orbit-submit" type="submit" disabled={busy}>{busy ? "Saving…" : "Save new password"}</button>
        </form>
      )}
      <p className="auth-switch"><Link href="/login">Back to sign in</Link></p>
    </AuthFrame>
  );
}
