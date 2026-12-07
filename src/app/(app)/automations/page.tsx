"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { SocialDraft } from "./social-draft";
import { api } from "@/lib/client";

const tone = (s: string) => (s === "ACTIVE" || s === "COMPLETED" ? "ok" : s === "FAILED" ? "bad" : s === "AWAITING_APPROVAL" || s === "PAUSED" ? "warn" : "");

export default function Automations() {
  const [items, setItems] = useState<any[] | null>(null);
  const [sandbox, setSandbox] = useState(true);
  const [scheduler, setScheduler] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busyId, setBusyId] = useState<string>();
  const [open, setOpen] = useState<string>();

  const refresh = useCallback(() => api("/api/automations").then((r) => { setItems(r.items); setSandbox(r.sandbox); setScheduler(r.scheduler); }).catch((e) => setError(e.message)), []);
  useEffect(() => { refresh(); }, [refresh]);

  async function toggleMode() {
    if (sandbox && !window.confirm("Allow confirmed automations in this workspace to contact connected providers?")) return;
    try {
      const result = await api("/api/automations", { method: "PATCH", body: { sandbox: !sandbox } });
      setSandbox(result.sandbox);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not change mode."); }
  }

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
      <p className="sub">Review a schedule before it runs. Sandbox tests simulate the action.</p>
      <div className="row orbit-mode-row">
        <Link className="btn primary" href="/assistant">Draft with Ask Orbit</Link>
        <button className="btn" type="button" onClick={toggleMode}>{sandbox ? "Enable live actions" : "Switch to sandbox"}</button>
      </div>
      {!scheduler && <p className="banner">Cloud scheduling is offline. You can save and test drafts here.</p>}
      <SocialDraft refresh={refresh} />
      {error && <div className="error" role="alert">{error}</div>}
      {note && <div className="banner">{note}</div>}
      {items.length === 0 && <div className="card empty">No automations yet. Ask the AI Assistant to draft one.</div>}
      {items.map((a) => {
        const action = a.definition?.actions?.[0];
        const social = action?.type === "send_whatsapp" || action?.type === "publish_instagram";
        return (
        <div className="card" key={a.id} style={{ marginBottom: 12 }}>
          <div className="row between">
            <div><strong>{a.name}</strong> <span className={`badge ${tone(a.status)}`}>{a.status.replace("_", " ")}</span>
              <div className="note">{a.nextRunAt ? `Next run: ${new Date(a.nextRunAt).toLocaleString()}` : "Not scheduled"} · {a.executionCount} executions</div></div>
            <div className="row">
              {(a.status === "DRAFT" || a.status === "PAUSED") && <button className="btn primary" disabled={busyId === a.id} onClick={() => act(a.id, "activate")}>Activate</button>}
              {a.status === "ACTIVE" && <button className="btn" disabled={busyId === a.id} onClick={() => act(a.id, "pause")}>Pause</button>}
              <button className="btn" disabled={busyId === a.id} onClick={() => act(a.id, "test")}>Test (sandbox)</button>
              {!social && a.status !== "DRAFT" && <button className="btn" disabled={busyId === a.id} onClick={() => act(a.id, "run")}>Run now</button>}
              <button className="btn" disabled={busyId === a.id} onClick={() => act(a.id, "duplicate")}>Duplicate</button>
              <button className="btn danger" disabled={busyId === a.id} onClick={() => act(a.id, "delete")}>Delete</button>
              <button className="btn" onClick={() => setOpen(open === a.id ? undefined : a.id)}>{open === a.id ? "Hide history" : "History"}</button>
            </div>
          </div>
          {social && <dl className="orbit-social-preview">
            <dt>Schedule</dt><dd>{new Date(a.definition.trigger.at).toLocaleString()} ({a.definition.trigger.timezone})</dd>
            {action.type === "send_whatsapp" ? <><dt>Recipient</dt><dd>{action.to}</dd><dt>Template</dt><dd>{action.template} ({action.language})</dd></> :
              <><dt>Image</dt><dd>{action.imageUrl}</dd>{action.caption && <><dt>Caption</dt><dd>{action.caption}</dd></>}</>}
          </dl>}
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
        );
      })}
    </>
  );
}
