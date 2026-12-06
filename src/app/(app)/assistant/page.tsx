"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client";
import type { CalendarDraft } from "@/ai/calendar-command";
import { CalendarDraftCard } from "./calendar-draft";
import { GmailAccount, type GmailDraft, type GmailSettings } from "../integrations/gmail-account";

type CalendarChoices = Record<"AM" | "PM", string>;

interface Turn { role: "user" | "assistant"; text: string; email?: GmailDraft; calendar?: CalendarDraft; choices?: CalendarChoices; draft?: { automationId: string; preview: any; warnings: string[]; aiProvider: string } }

export default function Assistant() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [conversationId, setConversationId] = useState<string>();
  const [pendingTime, setPendingTime] = useState<CalendarChoices>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    await sendText(input);
  }

  async function sendText(inputText: string, options = pendingTime) {
    const text = inputText.trim();
    if (!text || busy) return;
    const answer = text.toUpperCase().replaceAll(".", "");
    const message = options && (answer === "AM" || answer === "PM") ? options[answer] : text;
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setInput(""); setError(""); setBusy(true);
    setTurns((t) => [...t, { role: "user", text }]);
    try {
      const r = await api("/api/assistant", { method: "POST", body: { message, conversationId, timezone } });
      setConversationId(r.conversationId);
      setPendingTime(r.choices);
      setTurns((t) => [...t, r.kind === "draft"
        ? { role: "assistant", text: `I drafted "${r.preview.name}". It is not active yet. Review it below.`, draft: { automationId: r.automationId, preview: r.preview, warnings: r.warnings, aiProvider: r.aiProvider } }
        : { role: "assistant", text: r.reply, email: r.email, calendar: r.calendar, choices: r.choices }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally { setBusy(false); }
  }

  return (
    <>
      <h1>AI Assistant</h1>
      <p className="sub">Draft a Gmail message, schedule a Calendar event, or describe an automation. Review each draft before confirming.</p>
      <div className="list" style={{ marginBottom: 16 }}>
        {turns.length === 0 && <div className="empty">Try ‘Send an email to friend@example.com “Hello”’ or ‘Schedule German study tomorrow at 5 PM.’</div>}
        {turns.map((t, i) => (
          <div key={i}>
            <div className="label">{t.role === "user" ? "You" : "Orbit"}</div>
            <div>{t.text}</div>
            {t.choices && t.choices === pendingTime && (
              <div className="row" style={{ marginTop: 8 }}>
                {(["AM", "PM"] as const).map((period) => <button type="button" className="btn" disabled={busy} key={period} onClick={() => sendText(period, t.choices)}>{period}</button>)}
              </div>
            )}
            {t.calendar && <CalendarDraftCard draft={t.calendar} />}
            {t.email && <EmailDraft draft={t.email} />}
            {t.draft && <DraftCard {...t.draft} />}
          </div>
        ))}
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      <form onSubmit={send} className="row" style={{ flexWrap: "nowrap" }}>
        <input aria-label="Message" placeholder="What should I automate?" value={input} onChange={(e) => setInput(e.target.value)} maxLength={2000} />
        <button className="btn primary" disabled={busy || !input.trim()} type="submit">{busy ? "Thinking…" : "Send"}</button>
      </form>
    </>
  );
}

function EmailDraft({ draft }: { draft: GmailDraft }) {
  const [settings, setSettings] = useState<GmailSettings | null>();
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ gmail: GmailSettings | null }>("/api/integrations")
      .then((data) => setSettings(data.gmail))
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load Gmail accounts."));
  }, []);

  return (
    <div className="card" style={{ marginTop: 10 }}>
      <h2>Gmail draft</h2>
      {settings?.configured && settings.accounts.length ? <GmailAccount settings={settings} draft={draft} /> : (
        <>
          <p>To {draft.to}</p>
          <p style={{ whiteSpace: "pre-wrap" }}>{draft.message}</p>
          {error ? <p role="alert">{error}</p> : settings !== undefined
            ? <Link className="btn" href="/integrations">Connect Gmail in Integrations</Link>
            : <p role="status">Loading Gmail accounts…</p>}
        </>
      )}
    </div>
  );
}

function DraftCard({ automationId, preview, warnings, aiProvider }: { automationId: string; preview: any; warnings: string[]; aiProvider: string }) {
  const [state, setState] = useState<"idle" | "active" | "busy">("idle");
  const [err, setErr] = useState("");
  const t = preview.trigger;
  const when = t.type === "interval" ? `Every ${t.every} ${t.unit}` : t.type === "daily" ? `Daily at ${t.time}` : t.type === "weekly" ? `Weekly (${t.weekdays.join(",")}) at ${t.time}` : t.type === "once" ? `Once at ${new Date(t.at).toLocaleString()}` : "Webhook";

  async function activate() {
    setState("busy"); setErr("");
    try { await api(`/api/automations/${automationId}/activate`, { method: "POST", body: {} }); setState("active"); }
    catch (e) { setErr(e instanceof Error ? e.message : "Failed"); setState("idle"); }
  }

  return (
    <div className="card" style={{ marginTop: 10 }}>
      <div className="row between"><h2>{preview.name}</h2><span className="badge">AI: {aiProvider}</span></div>
      <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "150px 1fr", gap: "4px 12px" }}>
        <dt className="label">Schedule</dt><dd style={{ margin: 0 }}>{when} ({t.timezone ?? "n/a"})</dd>
        <dt className="label">Connected apps</dt><dd style={{ margin: 0 }}>{preview.connectors.join(", ") || "None (internal)"}</dd>
        <dt className="label">Recipients</dt><dd style={{ margin: 0 }}>{preview.recipients.join(", ") || "Set from the original message"}</dd>
        <dt className="label">Allowed hours</dt><dd style={{ margin: 0 }}>{preview.conditions.allowed_hours ? `${preview.conditions.allowed_hours.start}–${preview.conditions.allowed_hours.end}` : "Any time"}</dd>
        <dt className="label">Stops when</dt><dd style={{ margin: 0 }}>{[preview.stopConditions.reply_received && "a reply arrives", preview.stopConditions.maximum_attempts && `${preview.stopConditions.maximum_attempts} attempts reached`].filter(Boolean).join(" or ") || "Never (one-time)"}</dd>
        <dt className="label">Permissions</dt><dd style={{ margin: 0 }}>{preview.requiredPermissions.join("; ") || "None"}</dd>
        <dt className="label">Approval</dt><dd style={{ margin: 0 }}>{preview.approvalRequired ? "Required" : "Not required"}</dd>
      </dl>
      {warnings.length > 0 && <div className="banner" style={{ marginTop: 10 }}>{warnings.join("; ")}</div>}
      {err && <div className="error" role="alert">{err}</div>}
      <div className="row" style={{ marginTop: 12 }}>
        {state === "active" ? <span className="badge ok">Activated</span> : <button className="btn primary" disabled={state === "busy"} onClick={activate}>Activate</button>}
        <Link className="btn" href="/automations">Open in Automations</Link>
      </div>
    </div>
  );
}
