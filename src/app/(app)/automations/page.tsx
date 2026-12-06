"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";

const tone = (s: string) => (s === "ACTIVE" || s === "COMPLETED" ? "ok" : s === "FAILED" ? "bad" : s === "AWAITING_APPROVAL" || s === "PAUSED" ? "warn" : "");

export default function Automations() {
  const [items, setItems] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busyId, setBusyId] = useState<string>();
  const [open, setOpen] = useState<string>();

  const refresh = useCallback(() => api("/api/automations").then((r) => setItems(r.items)).catch((e) => setError(e.message)), []);
  useEffect(() => { refresh(); }, [refresh]);

  async function act(id: string, action: string) {
    if (action === "delete" && !confirm("Delete this automation and its history?")) return;
    setBusyId(id); setError(""); setNote("");
    try {
      const r = await api(`/api/automations/${id}/${action}`, { method: "POST", body: {} });
      if (r.outcome) setNote(`${action === "test" ? "Sandbox test" : "Run"}: ${r.outcome.status}${r.outcome.reason ? ` (${r.outcome.reason})` : ""}${r.outcome.error ? ` — ${r.outcome.error}` : ""}`);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Failed"); }
    finally { setBusyId(undefined); }
  }

  if (!items) return error ? <div className="error" role="alert">{error}</div> : <div className="card"><div className="skeleton" style={{ width: "50%" }} /></div>;

  return (
    <>
      <h1>Automations</h1>
      <p className="sub">Test runs in a sandbox and never contacts a provider.</p>
      {error && <div className="error" role="alert">{error}</div>}
      {note && <div className="banner">{note}</div>}
      {items.length === 0 && <div className="card empty">No automations yet. Ask the AI Assistant to draft one.</div>}
      {items.map((a) => (
        <div className="card" key={a.id} style={{ marginBottom: 12 }}>
          <div className="row between">
            <div><strong>{a.name}</strong> <span className={`badge ${tone(a.status)}`}>{a.status.replace("_", " ")}</span>
              <div className="note">{a.nextRunAt ? `Next run: ${new Date(a.nextRunAt).toLocaleString()}` : "Not scheduled"} · {a.executionCount} executions</div></div>
            <div className="row">
              {(a.status === "DRAFT" || a.status === "PAUSED") && <button className="btn primary" disabled={busyId === a.id} onClick={() => act(a.id, "activate")}>Activate</button>}
              {a.status === "ACTIVE" && <button className="btn" disabled={busyId === a.id} onClick={() => act(a.id, "pause")}>Pause</button>}
              <button className="btn" disabled={busyId === a.id} onClick={() => act(a.id, "test")}>Test (sandbox)</button>
              {a.status !== "DRAFT" && <button className="btn" disabled={busyId === a.id} onClick={() => act(a.id, "run")}>Run now</button>}
              <button className="btn" disabled={busyId === a.id} onClick={() => act(a.id, "duplicate")}>Duplicate</button>
              <button className="btn danger" disabled={busyId === a.id} onClick={() => act(a.id, "delete")}>Delete</button>
              <button className="btn" onClick={() => setOpen(open === a.id ? undefined : a.id)}>{open === a.id ? "Hide history" : "History"}</button>
            </div>
          </div>
          {open === a.id && (
            <div className="list" style={{ marginTop: 10 }}>
              {a.runs.length === 0 && <div className="empty">No runs yet.</div>}
              {a.runs.map((r: any) => (
                <div key={r.id}>
                  <span className={`badge ${tone(r.status)}`}>{r.status}</span> {r.sandbox && <span className="badge">sandbox</span>} <span className="note">{new Date(r.scheduledFor).toLocaleString()}</span>
                  {r.logs.map((l: any) => <div key={l.id} className="note">{l.ok ? "✓" : "✗"} {l.step}{l.providerStatus ? ` [${l.providerStatus}]` : ""} {l.message}</div>)}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </>
  );
}
