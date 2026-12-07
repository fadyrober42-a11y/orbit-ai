"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type { MetaAccountInfo } from "../integrations/meta-account";
import { api } from "@/lib/client";

export function SocialDraft({ refresh }: { refresh: () => Promise<unknown> }) {
  const [provider, setProvider] = useState<"whatsapp" | "instagram">("whatsapp");
  const [format, setFormat] = useState("post");
  const [accounts, setAccounts] = useState<MetaAccountInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api<{ meta: MetaAccountInfo[] }>("/api/integrations").then(({ meta }) => setAccounts(meta))
      .catch(() => setError("Could not load integrations."));
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const accountId = fields.get("account");
    const action = provider === "whatsapp"
      ? { type: "send_whatsapp", connector: provider, accountId, to: fields.get("phone"), template: fields.get("template"), language: fields.get("language"), consent: fields.has("consent") }
      : { type: "publish_instagram", connector: provider, accountId, format, imageUrl: fields.get("image"), caption: fields.get("caption") ?? "" };
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await api("/api/automations", {
        method: "POST", body: { action, schedule: fields.get("schedule"), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      });
      form.reset();
      setFormat("post");
      setSaved(true);
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save the draft."); }
    finally { setBusy(false); }
  }

  const choices = accounts.filter((a) => a.provider === provider);
  return (
    <section className="card orbit-automation-builder">
      <h2>Schedule a message or post</h2>
      <form className="stack" onSubmit={save}>
        <label>Platform<select value={provider} onChange={(event) => setProvider(event.target.value === "instagram" ? "instagram" : "whatsapp")}>
          <option value="whatsapp">WhatsApp Business</option><option value="instagram">Instagram Professional</option>
        </select></label>
        {choices.length === 0 ? <Link href="/integrations">Connect an account in Integrations</Link> : <>
          <label>Connected account<select name="account" key={provider}>{choices.map((a) => <option value={a.id} key={a.id}>{a.label}</option>)}</select></label>
          {provider === "whatsapp" ? <>
            <label>Recipient phone<input name="phone" type="tel" placeholder="+201…" required /></label>
            <label>Approved template name<input name="template" required placeholder="appointment_reminder" /></label>
            <label>Template language<input name="language" required defaultValue="en_US" /></label>
            <label className="row"><input type="checkbox" name="consent" required style={{ width: "auto" }} /> This recipient agreed to receive these messages.</label>
          </> : <>
            <label>Publish as<select value={format} onChange={(event) => setFormat(event.target.value)}><option value="post">Image post</option><option value="story">Image story</option></select></label>
            <label>Public HTTPS image URL<input name="image" type="url" required /></label>
            {format === "post" && <label>Caption<textarea name="caption" maxLength={2200} /></label>}
          </>}
          <label>Date and time<input name="schedule" type="datetime-local" required /></label>
          <p className="note">Times use your device’s time zone. Review the draft before activating it.</p>
          <button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save for review"}</button>
        </>}
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {saved && <p role="status">Draft saved. Review the details in the list below.</p>}
    </section>
  );
}
