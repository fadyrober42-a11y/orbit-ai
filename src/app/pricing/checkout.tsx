"use client";

import { useState } from "react";
import { api } from "@/lib/client";

type PaddleClient = {
  Environment: { set: (value: "sandbox") => void };
  Initialize: (options: { token: string; eventCallback: (data: { name: string }) => void }) => void;
  Checkout: { open: (options: { transactionId: string }) => void };
};
declare global { interface Window { Paddle?: PaddleClient } }
let initialized = false;

async function loadPaddle() {
  if (window.Paddle) return window.Paddle;
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    script.onload = () => resolve();
    script.onerror = () => { script.remove(); reject(new Error("Checkout could not load.")); };
    document.head.append(script);
  });
  if (!window.Paddle) throw new Error("Checkout could not load.");
  return window.Paddle;
}

export function Checkout({ manage }: { manage: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function open() {
    setBusy(true); setError("");
    try {
      if (manage) {
        const { url } = await api<{ url: string }>("/api/billing/portal", { method: "POST", body: {} });
        window.location.assign(url);
      } else {
        const result = await api<{ id: string; clientToken: string; sandbox: boolean }>("/api/billing/checkout", { method: "POST", body: {} });
        const paddle = await loadPaddle();
        if (!initialized) {
          if (result.sandbox) paddle.Environment.set("sandbox");
          paddle.Initialize({ token: result.clientToken, eventCallback: (event) => {
            if (event.name === "checkout.completed") setMessage("Payment submitted. Orbit confirms access once Paddle finishes processing it.");
            if (event.name === "checkout.closed") setBusy(false);
          } });
          initialized = true;
        }
        paddle.Checkout.open({ transactionId: result.id });
      }
    } catch (err) { setError(err instanceof Error ? err.message : "Could not open checkout."); setBusy(false); }
  }
  return <><button className="btn primary" disabled={busy} onClick={open}>{manage ? "Manage subscription" : "Subscribe to Orbit Pro"}</button>
    {message && <p role="status">{message}</p>}{error && <p role="alert" className="error">{error}</p>}</>;
}
