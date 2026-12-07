import { createHash, timingSafeEqual } from "node:crypto";
import { calendarFeed } from "@/core/calendar-file";
import { db } from "@/lib/db";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id") ?? "";
  const key = searchParams.get("key") ?? "";
  if (!/^[a-z0-9]{10,50}$/.test(id) || !/^[A-Za-z0-9_-]{43}$/.test(key)) return new Response(null, { status: 404 });
  const account = await db.connectedAccount.findFirst({
    where: { id, provider: "apple_calendar_feed", status: "CONNECTED" }, select: { workspaceId: true, scopes: true },
  });
  const hash = account?.scopes[0];
  if (!account || !hash || !/^[a-f0-9]{64}$/.test(hash) ||
      !timingSafeEqual(createHash("sha256").update(key).digest(), Buffer.from(hash, "hex"))) return new Response(null, { status: 404 });
  const reminders = await db.reminder.findMany({
    where: { workspaceId: account.workspaceId, status: { in: ["PENDING", "SNOOZED", "DELIVERED"] },
      dueAt: { gte: new Date(Date.now() - 7 * 86_400_000) } },
    select: { id: true, title: true, dueAt: true }, orderBy: { dueAt: "asc" }, take: 500,
  });
  return new Response(calendarFeed(reminders.map((r) => ({
    uid: r.id, title: r.title, start: r.dueAt.toISOString(), end: new Date(r.dueAt.getTime() + 300_000).toISOString(),
  }))), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" } });
}
