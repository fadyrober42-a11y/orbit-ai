"use client";
import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client";
import type { CalendarDraft } from "@/ai/calendar-command";
import { ReminderDraftCard, type ReminderDraft } from "./reminder-draft";
import { CalendarDraftCard } from "./calendar-draft";
import type { GmailDraft } from "../integrations/gmail-account";
import { EmailDraft } from "../integrations/email-draft";

type CalendarChoices = Record<"AM" | "PM", string>;

interface Turn { role: "user" | "assistant"; text: string; email?: GmailDraft; reminder?: ReminderDraft; calendar?: CalendarDraft; choices?: CalendarChoices; draft?: { automationId: string; preview: any; warnings: string[]; aiProvider: string } }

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
        ? { role: "assistant", text: `I drafted "${r.preview.name}". Review it below to activate it.`, draft: { automationId: r.automationId, preview: r.preview, warnings: r.warnings, aiProvider: r.aiProvider } }
        : { role: "assistant", text: r.reply, email: r.email, reminder: r.reminder, calendar: r.calendar, choices: r.choices }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally { setBusy(false); }
  }

  return (
    <>
      <header className="orbit-assistant-hero">
        <p className="orbit-kicker">Your personal assistant</p>
        <h1>Hi, I’m Orbit.</h1>
        <div className="orbit-art" aria-hidden="true"><i /><i /><i /></div>
        <p>What’s on your mind? I can keep track of a reminder, help you stay in touch, or make space in your calendar.</p>
      </header>
      <section className="orbit-conversation" aria-label="Conversation">
      <div className="orbit-chat-log" role="log" aria-live="polite">
        {turns.length === 0 && <div className="row orbit-starters" aria-label="Ask Orbit">
          {["Remind me to check in with Maya tomorrow at 6 PM", "Schedule time to plan my week tomorrow at 10 AM", "Help me check in with Maya", "Remind me to plan my day every day at 09:00"].map((example) => (
            <button key={example} type="button" className="btn" onClick={() => setInput(example)}>{example}</button>
          ))}
        </div>}
        {turns.map((t, i) => (
          <div key={i} className="orbit-chat-turn" data-role={t.role}>
            <div className="label">{t.role === "user" ? "You" : "Orbit"}</div>
            <div>{t.text}</div>
            {t.choices && t.choices === pendingTime && (
              <div className="row" style={{ marginTop: 8 }}>
                {(["AM", "PM"] as const).map((period) => <button type="button" className="btn" disabled={busy} key={period} onClick={() => sendText(period, t.choices)}>{period}</button>)}
              </div>
            )}
            {t.calendar && <CalendarDraftCard draft={t.calendar} />}
            {t.reminder && <ReminderDraftCard draft={t.reminder} />}
            {t.email && <EmailDraft draft={t.email} />}
            {t.draft && <DraftCard {...t.draft} />}
          </div>
        ))}
        {busy && <p className="orbit-thinking" role="status">Orbit is thinking<span aria-hidden="true">…</span></p>}
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      <form onSubmit={send} className="row" style={{ flexWrap: "nowrap" }}>
        <input aria-label="Message" placeholder="Ask Orbit to help…" value={input} onChange={(e) => setInput(e.target.value)} maxLength={2000} />
        <button className="btn primary" disabled={busy || !input.trim()} type="submit">{busy ? "Thinking…" : "Send"}</button>
      </form>
      </section>
    </>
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
