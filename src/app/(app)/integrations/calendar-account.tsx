"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/client";

const endpoint = "/api/integrations/google-calendar/events";
type CalendarEvent = { id: string; summary?: string; start: { date?: string; dateTime?: string } };
type CalendarSettings = { configured: boolean; accounts: { id: string; email: string }[] };

function eventWhen(start: CalendarEvent["start"]) {
  if (start.dateTime) return new Date(start.dateTime).toLocaleString();
  return start.date ?? "";
}

export function CalendarAccount({ settings }: { settings: CalendarSettings }) {
  const [accountId, setAccountId] = useState(settings.accounts[0]?.id ?? "");
  const [events, setEvents] = useState<CalendarEvent[]>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lastDraft = useRef<{ fields: string; eventId: string } | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    const status = url.searchParams.get("google_calendar");
    if (!status) return;
    if (status === "connected") setMessage("Google Calendar connected.");
    else setError("Google Calendar could not be connected. Try again and grant event permission.");
    url.searchParams.delete("google_calendar");
    window.history.replaceState(null, "", url);
  }, []);

  async function connect() {
    setBusy(true);
    setError("");
    try {
      const { url } = await api<{ url: string }>("/api/oauth/google/start", {
        method: "POST", body: { integration: "google_calendar" },
      });
      window.location.assign(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open Google sign-in.");
      setBusy(false);
    }
  }

  async function loadEvents() {
    setBusy(true);
    setError("");
    try {
      const data = await api<{ events: CalendarEvent[] }>(`${endpoint}?accountId=${encodeURIComponent(accountId)}`);
      setEvents(data.events);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Google Calendar.");
    } finally {
      setBusy(false);
    }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const title = String(fields.get("title") ?? "").trim();
    const start = new Date(String(fields.get("start")));
    const end = new Date(String(fields.get("end")));
    if (!title || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
      setError("Enter a title and an end time after the start time.");
      return;
    }
    const account = settings.accounts.find((item) => item.id === accountId);
    if (!account || !window.confirm(`Add “${title}” to ${account.email}’s calendar at ${start.toLocaleString()}?`)) return;
    const draft = { accountId, title, start: start.toISOString(), end: end.toISOString() };
    const key = JSON.stringify(draft);
    if (lastDraft.current?.fields !== key) {
      lastDraft.current = { fields: key, eventId: crypto.randomUUID().replaceAll("-", "") };
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api(endpoint, { method: "POST", body: { ...draft, eventId: lastDraft.current.eventId } });
      lastDraft.current = null;
      setEvents(undefined);
      setMessage("Event added to your primary Google Calendar.");
      form.reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm the event.");
    } finally {
      setBusy(false);
    }
  }

  if (!settings.configured) return <p className="note">Google sign-in needs server configuration.</p>;

  return (
    <div className="stack" style={{ marginTop: 12 }}>
      <button type="button" className="btn" disabled={busy} onClick={connect}>Connect Google Calendar</button>
      {settings.accounts.length > 0 && (
        <>
          <label>Calendar account <select value={accountId} disabled={busy} onChange={(event) => { setAccountId(event.target.value); setEvents(undefined); }}>
            {settings.accounts.map((account) => <option key={account.id} value={account.id}>{account.email}</option>)}
          </select></label>
          <button type="button" className="btn" disabled={busy} onClick={loadEvents}>Show upcoming events</button>
          {events && (events.length > 0 ? <ul>{events.map((item) => <li key={item.id}>{item.summary ?? "Untitled event"} · {eventWhen(item.start)}</li>)}</ul> : <p>No upcoming events.</p>)}
          <form className="stack" onSubmit={create}>
            <label>Event title <input name="title" maxLength={250} required /></label>
            <label>Start (your local time) <input name="start" type="datetime-local" required /></label>
            <label>End (your local time) <input name="end" type="datetime-local" required /></label>
            <button className="btn primary" type="submit" disabled={busy}>Add to Google Calendar</button>
          </form>
        </>
      )}
      {message && <p role="status">{message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
