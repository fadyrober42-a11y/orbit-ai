"use client";

import { useState } from "react";
import { api } from "@/lib/client";

export function AppleCalendar({ canManage }: { canManage: boolean }) {
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function update(revoke: boolean) {
    setBusy(true); setError(""); setNote("");
    try {
      const result = await api<{ url?: string }>("/api/calendar/apple", { method: revoke ? "DELETE" : "POST", body: {} });
      setUrl(result.url ?? "");
      setNote(revoke ? "The previous subscription link has been revoked." : "Your private calendar link is ready. Any previous link was replaced.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update the calendar link."); }
    finally { setBusy(false); }
  }

  return <section className="card stack">
    <h2>Apple Calendar</h2>
    <p>Subscribe to your Orbit reminders in Apple Calendar, or download an individual .ics event from Ask Orbit.</p>
    {canManage && <>
      <p className="note">Anyone with the subscription link can read upcoming reminder titles and times. Keep it private.</p>
      <div className="row"><button className="btn" type="button" disabled={busy} onClick={() => update(false)}>Create private calendar link</button>
        <button className="btn" type="button" disabled={busy} onClick={() => update(true)}>Revoke link</button></div>
      {url && <><input value={url} readOnly aria-label="Private Apple Calendar subscription URL" />
        <a href={url.replace(/^https?:/, "webcal:")}>Open in Apple Calendar</a></>}
    </>}
    {note && <p role="status">{note}</p>}
    {error && <p role="alert" className="error">{error}</p>}
  </section>;
}
