import { db } from "@/lib/db";
import { handle, json, requireSession } from "@/lib/http";

export const GET = handle(async () => {
  const s = await requireSession();
  const items = await db.automation.findMany({
    where: { workspaceId: s.workspaceId },
    orderBy: { updatedAt: "desc" },
    include: { runs: { orderBy: { scheduledFor: "desc" }, take: 5, include: { logs: { orderBy: { createdAt: "asc" } } } } },
  });
  return json({ items });
});
