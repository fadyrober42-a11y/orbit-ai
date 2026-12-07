import { plannedConnectors } from "@/connectors/registry";
import { db } from "@/lib/db";
import { calendarEventScope, gmailSendScope, googleOAuthConfig } from "@/lib/google-oauth";
import { env } from "@/lib/env";
import { handle, json, requireSession } from "@/lib/http";
import { getRegistry } from "@/lib/services";

/** Honest catalogue: working (mock or live), needs configuration, or planned. */
export const GET = handle(async () => {
  const s = await requireSession();
  const e = env();
  const accounts = await db.connectedAccount.findMany({ where: { workspaceId: s.workspaceId } });
  const configured = { gmail: !!(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET), outlook: !!(e.MICROSOFT_CLIENT_ID && e.MICROSOFT_CLIENT_SECRET) } as Record<string, boolean>;

  const built = getRegistry().list().map((c) => ({
    ...c,
    mode: e.CONNECTOR_MODE,
    // In live mode a connector is only "working" if OAuth credentials are configured.
    status: e.CONNECTOR_MODE === "mock" ? "working" : configured[c.id] ? "working" : "needs_configuration",
    connection: accounts.find((a: { provider: string }) => a.provider === c.id)?.status ?? "NOT_CONNECTED",
    lastSyncAt: accounts.find((a: { provider: string }) => a.provider === c.id)?.lastSyncAt ?? null,
  }));
  const member = await db.workspaceMember.findUnique({
    where: { userId_workspaceId: { userId: s.userId, workspaceId: s.workspaceId } },
    select: { role: true },
  });
  const canManage = member?.role === "OWNER" || member?.role === "ADMIN";
  const googleConfigured = !!googleOAuthConfig();
  const settings = (provider: string, scope: string) => canManage ? {
    configured: googleConfigured,
    accounts: accounts.flatMap((account) =>
      account.provider === provider && account.externalId && account.status === "CONNECTED" && account.scopes.includes(scope)
        ? [{ id: account.id, email: account.externalId }]
        : [],
    ),
  } : null;

  const gmail = settings("gmail", gmailSendScope);
  const calendar = settings("google_calendar", calendarEventScope);
  const calendarConnected = accounts.some((account) => account.provider === "google_calendar" && account.status === "CONNECTED");
  const meta = accounts.filter((a) => ["whatsapp", "instagram"].includes(a.provider) && a.status === "CONNECTED")
    .map(({ id, provider, externalId }) => ({ id, provider, label: externalId }));
  const items = [...built, {
    id: "google_calendar", name: "Google Calendar", category: "Calendar",
    status: calendarConnected ? "working" : "needs_configuration",
    connection: calendarConnected ? "CONNECTED" : "NOT_CONNECTED",
    actions: ["View upcoming events", "Create an event"],
    scopes: [], requires: [],
  }, ...plannedConnectors().filter(({ id }) => id !== "google_calendar" && id !== "whatsapp")];
  return json({ items, mode: e.CONNECTOR_MODE, gmail, calendar, meta, canManage });
});
