"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client";
import { GmailAccount, type GmailDraft, type GmailSettings } from "./gmail-account";

export function EmailDraft({ draft }: { draft: GmailDraft }) {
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
          <p>To {draft.to || "Add a recipient when sending"}</p>
          <p dir="auto"><strong>{draft.subject}</strong></p>
          <p dir="auto" style={{ whiteSpace: "pre-wrap" }}>{draft.message}</p>
          {error ? <p role="alert">{error}</p> : settings !== undefined
            ? <Link className="btn" href="/integrations">Connect Gmail in Integrations</Link>
            : <p role="status">Loading Gmail accounts…</p>}
        </>
      )}
    </div>
  );
}
