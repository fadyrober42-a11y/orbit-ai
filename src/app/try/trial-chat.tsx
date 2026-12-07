"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { askOnDevice, deviceModel } from "./device-ai";
import { api } from "@/lib/client";

type Message = { role: "user" | "assistant"; content: string };

export function TrialChat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [deviceAvailable, setDeviceAvailable] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => { void deviceModel()?.availability().then((value) => setDeviceAvailable(value !== "unavailable")).catch(() => {}); }, []);

  async function submit(onDevice = false) {
    const content = input.trim();
    if (busy || !content) return;
    setBusy(true);
    setError("");
    setStatus("Orbit is thinking…");
    try {
      const next = [...messages, { role: "user" as const, content }];
      const reply = onDevice ? await askOnDevice(next, setStatus)
        : (await api<{ reply: string }>("/api/try-chat", { method: "POST", body: { messages: next.slice(-9) } })).reply;
      setMessages([...next, { role: "assistant", content: reply }]);
      setInput("");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not get a reply."); }
    finally { setBusy(false); setStatus(""); }
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit();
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
        {busy && <p className="orbit-thinking" role="status">{status}</p>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <form className="row" onSubmit={send} style={{ flexWrap: "nowrap" }}>
        <input aria-label="Message" placeholder="Ask Orbit anything…" value={input} maxLength={2000} onChange={(event) => setInput(event.target.value)} />
        <button className="btn primary" type="submit" disabled={busy || !input.trim()}>Send</button>
      </form>
      {deviceAvailable && <button className="btn" style={{ marginTop: 10 }} type="button" disabled={busy || !input.trim()} onClick={() => void submit(true)}>Ask on this device</button>}
      <p className="note">Cloud preview messages are sent to the AI provider. <Link href="/login">Sign in to save reminders and build automations.</Link></p>
    </section>
  );
}
