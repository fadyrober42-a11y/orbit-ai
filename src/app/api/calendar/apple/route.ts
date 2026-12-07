import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { requireMailAdmin } from "@/lib/google-oauth";
import { handle, json, rateLimit, requireSession } from "@/lib/http";

const platform = "apple_calendar_feed";
export const POST = handle(async () => {
  const session = await requireSession();
  await requireMailAdmin(session);
  rateLimit(`apple-calendar:${session.userId}`, 5, 60_000);
  const capability = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(capability).digest("hex");
  const feed = await db.connectedAccount.upsert({
    where: { workspaceId_provider_externalId: { workspaceId: session.workspaceId, provider: platform, externalId: "reminders" } },
    create: { workspaceId: session.workspaceId, provider: platform, externalId: "reminders", status: "CONNECTED", scopes: [hash] },
    update: { status: "CONNECTED", scopes: [hash] },
    select: { id: true },
  });
  const url = new URL("/api/calendar/apple/feed", env().APP_URL);
  url.searchParams.set("id", feed.id);
  url.searchParams.set("key", capability);
  return Response.json({ url: url.href }, { headers: { "Cache-Control": "no-store" } });
});
export const DELETE = handle(async () => {
  const session = await requireSession();
  await requireMailAdmin(session);
  await db.connectedAccount.updateMany({
    where: { workspaceId: session.workspaceId, provider: platform, externalId: "reminders" },
    data: { status: "REVOKED", scopes: [] },
  });
  return json({ ok: true });
});
