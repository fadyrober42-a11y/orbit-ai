"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "@/lib/client";
import { AuthFrame } from "../auth-frame";

export default function LoginPage() {
  const [register, setRegister] = useState(false);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setRegister(new URLSearchParams(window.location.search).get("mode") === "signup");
    setReady(true);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const { name, email, password } = Object.fromEntries(new FormData(event.currentTarget));
    if (register && new TextEncoder().encode(String(password)).length > 72) {
      setError("Choose a password of 72 bytes or fewer. Some characters use more than one byte.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const credentials = { email: String(email).trim(), password };
      await api(register ? "/api/auth/register" : "/api/auth/login", {
        method: "POST",
        body: register ? { ...credentials, name: String(name).trim(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } : credentials,
      });
      window.location.assign("/assistant");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
      setBusy(false);
    }
  }

  return (
    <AuthFrame>
      <h1 id="auth-heading">{register ? "Create your account" : "Welcome back"}</h1>
      <p className="auth-summary">{register ? "Start your 30-day free trial." : "Sign in to your Orbit workspace."}</p>
      <form className="orbit-form" method="post" onSubmit={submit}>
        {register && <label>Name<input name="name" autoComplete="name" maxLength={100} required /></label>}
        <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
        <div>
          <div className="row between">
            <label htmlFor="orbit-password">Password</label>
            {!register && <Link href="/forgot-password">Forgot password?</Link>}
          </div>
          <div className="orbit-password">
            <input id="orbit-password" name="password" type={visible ? "text" : "password"} autoComplete={register ? "new-password" : "current-password"} required minLength={register ? 10 : undefined} />
            <button type="button" onClick={() => setVisible((value) => !value)} aria-controls="orbit-password">{visible ? "Hide" : "Show"}</button>
          </div>
          {register && <p className="note">Use at least 10 characters.</p>}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary orbit-submit" disabled={!ready || busy}>{busy ? "Please wait…" : register ? "Create account" : "Sign in"}</button>
      </form>
      <p className="auth-switch">
        {register ? "Already have an account?" : "New to Orbit?"}{" "}
        <button type="button" disabled={!ready || busy} onClick={() => { setRegister(!register); setVisible(false); setError(""); }}>
          {register ? "Sign in" : "Create an account"}
        </button>
      </p>
        <p className="note">You can <Link href="/try">try Orbit’s AI chat</Link> before signing in.</p>
    </AuthFrame>
  );
}
