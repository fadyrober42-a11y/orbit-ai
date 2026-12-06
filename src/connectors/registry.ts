import { GmailConnector, gmailInfo } from "./gmail";
import { MockMailConnector, SandboxMailConnector } from "./mock";
import { OutlookConnector, outlookInfo } from "./outlook";
import type { ConnectorInfo, MailConnector, TokenProvider } from "./types";

export type ConnectorMode = "mock" | "live";

/** Catalogue shown on the Integrations page. Only connectors with real code are "needs_configuration"; the rest are honestly "planned". */
const PLANNED: Array<Pick<ConnectorInfo, "id" | "name" | "category">> = [
  { id: "google_calendar", name: "Google Calendar", category: "Calendar" },
  { id: "outlook_calendar", name: "Outlook Calendar", category: "Calendar" },
  { id: "telegram", name: "Telegram Bot API", category: "Communication" },
  { id: "slack", name: "Slack", category: "Communication" },
  { id: "teams", name: "Microsoft Teams", category: "Communication" },
  { id: "whatsapp", name: "WhatsApp Business Cloud API", category: "Communication" },
  { id: "twilio", name: "Twilio SMS", category: "Communication" },
  { id: "google_drive", name: "Google Drive", category: "Files & Data" },
  { id: "google_sheets", name: "Google Sheets", category: "Files & Data" },
  { id: "notion", name: "Notion", category: "Productivity" },
  { id: "todoist", name: "Todoist", category: "Productivity" },
  { id: "github", name: "GitHub", category: "Developer" },
  { id: "webhooks", name: "Webhooks", category: "Developer" },
];

export function plannedConnectors(): ConnectorInfo[] {
  return PLANNED.map((p) => ({ ...p, status: "planned" as const, actions: [], triggers: [], scopes: [], requires: [] }));
}

export class ConnectorRegistry {
  private connectors = new Map<string, MailConnector>();
  register(c: MailConnector) {
    this.connectors.set(c.info.id, c);
  }
  get(id: string): MailConnector {
    const c = this.connectors.get(id);
    if (!c) throw new Error(`No connector registered for "${id}"`);
    return c;
  }
  /** In sandbox mode every connector is wrapped so nothing can leave the system. */
  getFor(id: string, sandbox: boolean): MailConnector {
    const c = this.get(id);
    return sandbox ? new SandboxMailConnector(c) : c;
  }
  list(): ConnectorInfo[] {
    return [...this.connectors.values()].map((c) => ({ ...c.info, status: c.mode === "live" ? c.info.status : ("working" as const) }));
  }
}

export function createRegistry(mode: ConnectorMode, tokens?: TokenProvider): ConnectorRegistry {
  const r = new ConnectorRegistry();
  if (mode === "live") {
    if (!tokens) throw new Error("live mode needs a TokenProvider");
    r.register(new GmailConnector(tokens));
    r.register(new OutlookConnector(tokens));
  } else {
    r.register(new MockMailConnector(gmailInfo));
    r.register(new MockMailConnector(outlookInfo));
  }
  return r;
}
