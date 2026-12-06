import { z } from "zod";
import { db } from "@/lib/db";
import { body, handle, json, requireSession } from "@/lib/http";

const Input = z.object({ enabled: z.boolean() });

/** Global kill switch: blocks all new executions (worker and engine both check it) and pauses scheduling. */
export const POST = handle(async (req) => {
  const s = await requireSession();
  const { enabled } = await body(req, Input);
  await db.workspace.update({ where: { id: s.workspaceId }, data: { emergencyStop: enabled } });
  if (enabled) {
    await db.scheduledJob.updateMany({ where: { workspaceId: s.workspaceId, state: { in: ["pending", "enqueued"] } }, data: { state: "cancelled" } });
  }
  await db.auditLog.create({ data: { workspaceId: s.workspaceId, actorId: s.userId, action: enabled ? "emergency_stop.on" : "emergency_stop.off" } });
  return json({ ok: true, emergencyStop: enabled });
});
