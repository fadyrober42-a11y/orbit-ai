"use client";

import { useEffect, useState, type FormEvent } from "react";
import { api } from "@/lib/client";

export interface GmailSettings {
  configured: boolean;
  accounts: { id: string; email: string }[];
}

export interface GmailDraft {
  to: string;
  subject: string;
  message: string;
}

export function GmailAccount({ settings, draft }: { settings: GmailSettings; draft?: GmailDraft }) {
  const [accountId, setAccountId] = useState(settings.accounts[0]?.id ?? "");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const url = new URL(window.location.href);
    const status = url.searchParams.get("gmail");
    if (status === "connected") setResult("Gmail connected.");
    if (status === "failed") setError("Gmail could not be connected. Try again and grant sending permission.");
    if (status) {
      url.searchParams.delete("gmail");
      window.history.replaceState(null, "", url);
    }
  }, []);

  async function connect() {
    setBusy(true);
    setError("");
    try {
      const { url } = await api<{ url: string }>("/api/oauth/google/start", { method: "POST" });
      window.location.assign(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open Google sign-in.");
      setBusy(false);
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const { to, subject, message } = Object.fromEntries(new FormData(form));
    const sender = settings.accounts.find((account) => account.id === accountId)?.email;
    if (!sender || !window.confirm(`Send this email from ${sender} to ${to}?`)) return;
    setResult("");
    setError("");
    setBusy(true);
    try {
      await api("/api/integrations/gmail/send", {
        method: "POST",
        body: { accountId, to, subject, message },
      });
      form.reset();
      setResult("Gmail accepted the message. Check your Sent folder.");
      if (draft) setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gmail did not confirm the send.");
    } finally {
      setBusy(false);
    }
  }

  if (!settings.configured) return <p className="note">Gmail sign-in needs server configuration.</p>;

  return (
    <div className="stack" style={{ marginTop: 12 }}>
      {!draft && <button type="button" className="btn" disabled={busy} onClick={connect}>Connect Gmail</button>}
      {settings.accounts.length > 0 && !sent && (
        <form className="stack" onSubmit={send}>
          <label>From <select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
            {settings.accounts.map((account) => <option key={account.id} value={account.id}>{account.email}</option>)}
          </select></label>
          <label>To <input name="to" type="email" defaultValue={draft?.to} required /></label>
          <label>Subject <input name="subject" defaultValue={draft?.subject} maxLength={200} required /></label>
          <label>Message <textarea name="message" defaultValue={draft?.message} maxLength={10000} required /></label>
          <button className="btn primary" disabled={busy}>Send real email</button>
        </form>
      )}
      {result && <div role="status">{result}</div>}
      {error && <div className="error" role="alert">{error}</div>}
    </div>
  );
}
