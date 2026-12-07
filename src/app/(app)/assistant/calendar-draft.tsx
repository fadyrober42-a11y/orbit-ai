"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { CalendarDraft } from "@/ai/calendar-command";
import { calendarFile } from "@/core/calendar-file";
import { api } from "@/lib/client";

interface Account { id: string; email: string }

export function CalendarDraftCard({ draft, notifyAtStart = false }: { draft: CalendarDraft; notifyAtStart?: boolean }) {
  const [accounts, setAccounts] = useState<Account[]>();
  const [accountId, setAccountId] = useState("");
  const [eventId] = useState(() => crypto.randomUUID().replaceAll("-", ""));
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState("");
  const format = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: draft.timezone });

  useEffect(() => {
    api<{ calendar: { accounts: Account[] } | null }>("/api/integrations")
      .then(({ calendar }) => {
        const connected = calendar?.accounts ?? [];
        setAccounts(connected);
        setAccountId(connected[0]?.id ?? "");
      })
      .catch(() => setError("Could not load your Google Calendar accounts."));
  }, []);

  async function confirm() {
    if (!accountId || status !== "idle") return;
    setError("");
    setStatus("saving");
    try {
      await api("/api/integrations/google-calendar/events", {
        method: "POST",
        body: { accountId, eventId, title: draft.title, start: draft.start, end: draft.end, notifyAtStart },
      });
      setStatus("saved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the event.");
      setStatus("idle");
    }
  }

  function downloadCalendar() {
    const url = URL.createObjectURL(new Blob([calendarFile(draft, eventId, notifyAtStart)], { type: "text/calendar;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "orbit-event.ics";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  return (
    <div className="card stack" style={{ marginTop: 10 }}>
      <h2>{draft.title}</h2>
      <p>{format.format(new Date(draft.start))} to {format.format(new Date(draft.end))} ({draft.timezone})</p>
      {notifyAtStart && <p className="note">Google Calendar will handle the alert at the scheduled time based on your notification settings.</p>}
      {accounts && accounts.length > 0 && status !== "saved" && (
        <>
          <label>Calendar account <select value={accountId} disabled={status !== "idle"} onChange={(event) => setAccountId(event.target.value)}>
            {accounts.map((account) => <option key={account.id} value={account.id}>{account.email}</option>)}
          </select></label>
          <button type="button" className="btn primary" disabled={status !== "idle"} onClick={confirm}>Confirm and add to Calendar</button>
        </>
      )}
      {accounts?.length === 0 && <Link className="btn" href="/integrations">Connect Google Calendar</Link>}
      <button type="button" className="btn" onClick={downloadCalendar}>Download for Apple Calendar</button>
      {status === "saved" && <p role="status">Event added to Google Calendar.</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}
