import { plannedConnectors } from "@/connectors/registry";
import { db } from "@/lib/db";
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
  return json({ items: [...built, ...plannedConnectors()], mode: e.CONNECTOR_MODE });
});
