"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type WorkspaceData = {
  account: { email: string; emailVerified: boolean };
  workspace: { name: string; timezone: string };
  reminders: unknown[];
  automations: unknown[];
  conversations: unknown[];
};

export default function DataPage() {
  const [data, setData] = useState<WorkspaceData>();
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<WorkspaceData>("/api/data").then(setData).catch((err) => setError(err.message));
    if (new URLSearchParams(window.location.search).get("email") === "invalid") setError("The verification link is invalid or expired.");
  }, []);

  async function verify() {
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/request-verification", { method: "POST", body: {} });
      setNote("Check your inbox for the verification link.");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not send the email."); }
    finally { setBusy(false); }
  }

  function download() {
    if (!data) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "orbit-workspace-data.json";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  return (
    <>
      <h1>Your data</h1>
      <p className="sub">View and export records from this workspace.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {note && <p role="status">{note}</p>}
      {data && <>
        <section className="card stack">
          <h2>{data.workspace.name}</h2>
          <p>{data.account.email} · {data.account.emailVerified ? "Email verified" : "Email verification pending"}</p>
          {!data.account.emailVerified && <button className="btn" disabled={busy} onClick={verify}>Send verification link</button>}
          <p>{data.reminders.length} reminders · {data.automations.length} automations · {data.conversations.length} conversations</p>
          <button className="btn primary" onClick={download}>Export workspace records</button>
        </section>
        <p className="note">The export includes reminders and summaries of automations and conversations.</p>
      </>}
    </>
  );
}
