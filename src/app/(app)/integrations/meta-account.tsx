"use client";

import { useState, type FormEvent } from "react";
import { api } from "@/lib/client";

export type MetaAccountInfo = { id: string; provider: "whatsapp" | "instagram"; label: string | null };

export function MetaAccount({ provider, accounts, refresh }: {
  provider: MetaAccountInfo["provider"]; accounts: MetaAccountInfo[]; refresh: () => Promise<unknown>;
}) {
  const whatsapp = provider === "whatsapp";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await api("/api/integrations/meta", { method: "POST", body: { provider, externalId: data.get("account"), token: data.get("token") } });
      form.reset();
      setSaved(true);
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not connect this account."); }
    finally { setBusy(false); }
  }
  return (
    <section className="card stack">
      <h2>{whatsapp ? "WhatsApp Business" : "Instagram Professional"}</h2>
      <p className="note">{whatsapp ? "Use a Cloud API business phone number and an approved message template." : "Use an Instagram Login publishing token for a professional account. Stories require a business account."}</p>
      {accounts.filter((a) => a.provider === provider).map((a) => <p key={a.id} role="status">Connected account {a.label}</p>)}
      <form className="stack" onSubmit={save}>
        <label>{whatsapp ? "Business phone number ID" : "Instagram account ID"}<input name="account" inputMode="numeric" required /></label>
        <label>Meta access token<input name="token" type="password" autoComplete="off" required /></label>
        <button className="btn" disabled={busy}>{busy ? "Verifying…" : "Verify and connect"}</button>
      </form>
      {saved && <p role="status">Account connection saved.</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
