"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Reminders } from "../reminders";
import { api } from "@/lib/client";

type Dash = Awaited<ReturnType<typeof load>>;
const load = () => api<any>("/api/dashboard");

export default function Overview() {
  const [d, setD] = useState<Dash | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => load().then(setD).catch((e) => setError(e.message)), []);
  useEffect(() => { refresh(); }, [refresh]);

  async function decide(id: string, decision: "approve" | "reject") {
    setBusy(true); setError("");
    try { await api(`/api/approvals/${id}`, { method: "POST", body: { decision } }); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Failed"); }
    finally { setBusy(false); }
  }
  async function stop(enabled: boolean) {
    setBusy(true);
    try { await api("/api/emergency-stop", { method: "POST", body: { enabled } }); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Failed"); }
    finally { setBusy(false); }
  }

  if (error && !d) return <div className="error" role="alert">{error}</div>;
  if (!d) return <div className="card"><div className="skeleton" style={{ width: "40%" }} /></div>;
  const c = d.cards;

  return (
    <>
      <div className="row between">
        <div><h1>Overview</h1><p className="sub">Everything here is calculated from your real activity.</p></div>
        {d.mode.emergencyStop
          ? <button className="btn primary" disabled={busy} onClick={() => stop(false)}>Resume automations</button>
          : <button className="btn danger" disabled={busy} onClick={() => stop(true)}>Emergency stop</button>}
      </div>
      {d.mode.emergencyStop && <div className="banner bad" role="alert">Emergency stop is ON. No automation will run until you resume.</div>}
      {d.mode.sandbox && <div className="banner">Sandbox mode is on: automations are simulated and nothing is sent to real recipients.</div>}
      {error && <div className="error" role="alert">{error}</div>}

      <Link href="/assistant" className="card orbit-dashboard-assistant">
        <div><strong>Ask Orbit</strong><p>Set a reminder, plan your day, or check in with someone.</p></div>
        <span aria-hidden="true">→</span>
      </Link>
      <Reminders />

      <div className="grid">
        <Stat label="Active automations" value={c.activeAutomations} />
        <Stat label="Messages sent (confirmed by provider)" value={c.messagesSent} note={c.simulatedMessages ? `${c.simulatedMessages} simulated, not counted` : undefined} />
        <Stat label="Tasks completed (7 days)" value={c.tasksCompleted} />
        <Stat label="Pending reminders" value={c.pendingReminders} />
        <Stat label="Estimated time saved" value={`${c.estimatedMinutesSaved} min`} note={`Assumes ${c.minutesSavedAssumption}`} />
        <Stat label="Success rate (7 days)" value={c.successRate === null ? "No runs yet" : `${c.successRate}%`} />
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h2>Pending approvals</h2>
        {d.pendingApprovals.length === 0 ? <div className="empty">Nothing waiting for you.</div> : (
          <div className="list">{d.pendingApprovals.map((a: any) => (
            <div key={a.id}>
              <div>{a.summary}</div>
              <pre className="note" style={{ whiteSpace: "pre-wrap" }}>{a.payload?.body}</pre>
              <div className="row"><button className="btn primary" disabled={busy} onClick={() => decide(a.id, "approve")}>Approve &amp; send</button><button className="btn" disabled={busy} onClick={() => decide(a.id, "reject")}>Reject</button></div>
            </div>))}</div>)}
      </div>

      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
        <div className="card"><h2>Upcoming runs</h2>
          {d.upcoming.length === 0 ? <div className="empty">No active schedules. <Link href="/assistant">Create one</Link>.</div>
            : <div className="list">{d.upcoming.map((u: any) => <div key={u.id}>{u.name}<div className="note">{new Date(u.nextRunAt).toLocaleString()}</div></div>)}</div>}</div>
        <div className="card"><h2>Recently completed</h2>
          {d.recentCompleted.length === 0 ? <div className="empty">Nothing yet.</div>
            : <div className="list">{d.recentCompleted.map((r: any) => <div key={r.id}>{r.name}<div className="note">{r.at && new Date(r.at).toLocaleString()}</div></div>)}</div>}</div>
        <div className="card"><h2>Failed executions</h2>
          {d.recentFailed.length === 0 ? <div className="empty">No failures.</div>
            : <div className="list">{d.recentFailed.map((r: any) => <div key={r.id}>{r.name}<div className="error">{r.error}</div></div>)}</div>}</div>
      </div>
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return <div className="card"><div className="stat">{value}</div><div className="label">{label}</div>{note && <div className="note">{note}</div>}</div>;
}
