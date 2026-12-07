"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client";

type Reminder = { id: string; title: string; dueAt: string };

export function Reminders({ compact = false }: { compact?: boolean }) {
  const [items, setItems] = useState<Reminder[]>([]);
  const [now, setNow] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const refresh = useCallback(async () => {
    try {
      setItems((await api<{ reminders: Reminder[] }>("/api/reminders")).reminders);
      setNow(Date.now());
      setError("");
    } catch {
      setError("Reminders couldn’t load. Orbit will retry.");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => { if (!document.hidden) void refresh(); }, 30_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("orbit-reminders-changed", refresh);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("orbit-reminders-changed", refresh);
    };
  }, [refresh]);

  async function done(id: string) {
    setBusy(id);
    try {
      await api("/api/reminders", { method: "PATCH", body: { id } });
      setItems((previous) => previous.filter((item) => item.id !== id));
      window.dispatchEvent(new Event("orbit-reminders-changed"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t complete that reminder.");
    } finally { setBusy(""); }
  }

  const due = items.filter((item) => new Date(item.dueAt).getTime() <= now);
  if (compact) return due.length ? (
    <div className="orbit-reminder-alert" role="status">
      <strong>{due.length === 1 ? "A reminder is due" : `${due.length} reminders are due`}</strong>
      {" · "}<Link href="/dashboard#reminders">See reminders</Link>
    </div>
  ) : null;

  return (
    <section className="card orbit-reminder-list" id="reminders">
      <div className="row between"><h2>Your reminders</h2><Link href="/assistant">Ask Orbit for a reminder</Link></div>
      {error && <p className="error" role="alert">{error}</p>}
      {!items.length && !error && <p className="sub">Try “Remind me to check in with Maya tomorrow at 6 PM.”</p>}
      <div className="list">
        {items.map((item) => (
          <div key={item.id} className="row between">
            <div><strong>{item.title}</strong><div className="note">{due.includes(item) ? "Due · " : ""}{new Date(item.dueAt).toLocaleString()}</div></div>
            <button className="btn" disabled={Boolean(busy)} onClick={() => done(item.id)}>Mark done</button>
          </div>
        ))}
      </div>
    </section>
  );
}
