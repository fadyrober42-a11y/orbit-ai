"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppleCalendar } from "./apple-calendar";
import { MetaAccount, type MetaAccountInfo } from "./meta-account";
import { api } from "@/lib/client";
import { CalendarAccount } from "./calendar-account";
import { GmailAccount, type GmailSettings } from "./gmail-account";

const STATUS: Record<string, { label: string; cls: string }> = {
  working: { label: "Available", cls: "ok" },
  needs_configuration: { label: "Needs configuration", cls: "warn" },
  planned: { label: "Planned (not built)", cls: "" },
};

export default function Integrations() {
  const [data, setData] = useState<{ items: any[]; mode: string; gmail: GmailSettings | null; calendar: GmailSettings | null; meta: MetaAccountInfo[]; canManage: boolean } | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const refresh = useCallback(() => api("/api/integrations").then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { void refresh(); }, [refresh]);

  const shown = useMemo(() => (data?.items ?? []).filter((i) => `${i.name} ${i.category}`.toLowerCase().includes(q.toLowerCase())), [data, q]);
  if (!data) return error ? <div className="error" role="alert">{error}</div> : <div className="card"><div className="skeleton" style={{ width: "50%" }} /></div>;

  return (
    <>
      <h1>Integrations</h1>
      <p className="sub">Connect the apps you want Orbit to work with.</p>
      {data.mode === "mock" && <div className="banner">Automation runs use simulated connectors.</div>}
      <div className="grid">
        {data.canManage && (["whatsapp", "instagram"] as const).map((provider) =>
          <MetaAccount key={provider} provider={provider} accounts={data.meta} refresh={refresh} />)}
        <AppleCalendar canManage={data.canManage} />
      </div>
      <input aria-label="Search integrations" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 16 }} />
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
        {shown.length === 0 && <div className="empty">No integrations match “{q}”.</div>}
        {shown.map((i) => (
          <div className="card" key={i.id}>
            <div className="row between"><strong>{i.name}</strong><span className={`badge ${STATUS[i.status]?.cls}`}>{STATUS[i.status]?.label}</span></div>
            <div className="note">{i.category}</div>
            {i.actions.length > 0 && <div className="note">Actions: {i.actions.join(", ")}</div>}
            {i.scopes.length > 0 && <div className="note">Permissions: {i.scopes.join(", ")}</div>}
            {i.requires.length > 0 && i.status === "needs_configuration" && <div className="note">Requires: {i.requires.join("; ")}</div>}
            {i.status !== "planned" && <div className="note">Connection: {String(i.connection).toLowerCase().replace("_", " ")}</div>}
            {i.id === "gmail" && data.gmail && <GmailAccount settings={data.gmail} />}
            {i.id === "google_calendar" && data.calendar && <CalendarAccount settings={data.calendar} />}
          </div>
        ))}
      </div>
    </>
  );
}
