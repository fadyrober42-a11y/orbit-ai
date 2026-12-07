"use client";

import { useState } from "react";
import { CalendarDraftCard } from "./calendar-draft";
import { api } from "@/lib/client";

export type ReminderDraft = { title: string; dueAt: string; timezone: string };

export function ReminderDraftCard({ draft }: { draft: ReminderDraft }) {
  const [id, setId] = useState("");
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [calendar, setCalendar] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (status !== "idle") return;
    const reminderId = id || crypto.randomUUID();
    setId(reminderId);
    setStatus("saving");
    setError("");
    try {
      await api("/api/reminders", { method: "POST", body: { id: reminderId, title: draft.title, dueAt: draft.dueAt } });
      setStatus("saved");
      window.dispatchEvent(new Event("orbit-reminders-changed"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "I couldn’t save the reminder.");
      setStatus("idle");
    }
  }

  return (
    <div className="card stack">
      <strong>{draft.title}</strong>
      <p>{new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: draft.timezone }).format(new Date(draft.dueAt))} ({draft.timezone})</p>
      {status === "saved" ? <p role="status">Saved to your Orbit reminders.</p> :
        <button type="button" className="btn primary" disabled={status === "saving"} onClick={save}>Save reminder</button>}
      {status === "saved" && !calendar && <button type="button" className="btn" onClick={() => setCalendar(true)}>Add a Google Calendar alert</button>}
      {calendar && <CalendarDraftCard notifyAtStart draft={{
        title: draft.title, timezone: draft.timezone, start: draft.dueAt,
        end: new Date(Date.parse(draft.dueAt) + 5 * 60_000).toISOString(),
      }} />}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
