import { db } from "@/lib/db";
import { handle, requireSession } from "@/lib/http";

export const GET = handle(async () => {
  const session = await requireSession();
  const workspaceId = session.workspaceId;
  const [account, workspace, reminders, automations, conversations, verification] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: session.userId }, select: { name: true, email: true, createdAt: true } }),
    db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { name: true, timezone: true, createdAt: true } }),
    db.reminder.findMany({ where: { workspaceId }, orderBy: { dueAt: "asc" } }),
    db.automation.findMany({ where: { workspaceId }, select: { name: true, status: true, nextRunAt: true, executionCount: true, createdAt: true }, orderBy: { createdAt: "desc" } }),
    db.aIConversation.findMany({ where: { workspaceId }, select: { title: true, createdAt: true, _count: { select: { messages: true } } }, orderBy: { createdAt: "desc" } }),
    db.webhookEvent.findFirst({ where: { source: "orbit-email-verification", workspaceId, deliveryId: session.userId, verified: true } }),
  ]);
  const data = { account: { ...account, emailVerified: verification?.payload === account.email }, workspace, reminders, automations, conversations };
  return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
});
