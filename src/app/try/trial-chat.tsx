"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { api } from "@/lib/client";

type Message = { role: "user" | "assistant"; content: string };

export function TrialChat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = input.trim();
    if (busy || !content) return;
    setBusy(true);
    setError("");
    try {
      const next = [...messages, { role: "user" as const, content }];
      const result = await api<{ reply: string }>("/api/try-chat", { method: "POST", body: { messages: next.slice(-9) } });
      setMessages([...next, { role: "assistant", content: result.reply }]);
      setInput("");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not get a reply."); }
    finally { setBusy(false); }
  }

  return (
    <section className="orbit-conversation" aria-label="Try AI chat">
      <div className="orbit-chat-log" role="log" aria-live="polite">
        {messages.length === 0 && <div className="row orbit-starters">
          {["Help me plan a study week", "Explain Power BI slicers with an example"].map((example) => (
            <button key={example} type="button" className="btn" onClick={() => setInput(example)}>{example}</button>
          ))}
        </div>}
        {messages.map((message, index) => <div className="orbit-chat-turn" data-role={message.role} key={index}>
          <div className="label">{message.role === "user" ? "You" : "Orbit"}</div>
          <div>{message.content}</div>
        </div>)}
        {busy && <p className="orbit-thinking" role="status">Orbit is thinking…</p>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <form className="row" onSubmit={send} style={{ flexWrap: "nowrap" }}>
        <input aria-label="Message" placeholder="Ask Orbit anything…" value={input} maxLength={2000} onChange={(event) => setInput(event.target.value)} />
        <button className="btn primary" type="submit" disabled={busy || !input.trim()}>Send</button>
      </form>
      <p className="note">Preview messages are sent to the AI provider. <Link href="/login">Sign in to save reminders and build automations.</Link></p>
    </section>
  );
}
