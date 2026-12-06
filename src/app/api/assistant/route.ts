import { z } from "zod";
import { draftEmailCommand } from "@/ai/email-command";
import { planAutomation } from "@/ai/planner";
import { db } from "@/lib/db";
import { body, handle, json, rateLimit, requireSession } from "@/lib/http";
import { getAI } from "@/lib/services";

const Input = z.object({ message: z.string().min(1).max(2000), conversationId: z.string().optional() });

/**
 * Turns a natural-language request into a DRAFT automation plus a preview. Nothing is activated
 * and nothing is sent: activation is a separate, explicit user action.
 */
export const POST = handle(async (req) => {
  const s = await requireSession();
  rateLimit(`assistant:${s.userId}`, 20, 60_000);
  const { message, conversationId } = await body(req, Input);

  const convo = conversationId
    ? await db.aIConversation.findFirst({ where: { id: conversationId, workspaceId: s.workspaceId } })
    : await db.aIConversation.create({ data: { workspaceId: s.workspaceId, title: message.slice(0, 60) } });
  if (!convo) return json({ error: "Conversation not found" }, 404);

  await db.aIConversationMessage.create({ data: { conversationId: convo.id, role: "user", content: message } });

  const email = draftEmailCommand(message);
  if (email) {
    const reply = "I drafted the email. Add a subject and review it before sending.";
    await db.aIConversationMessage.create({ data: { conversationId: convo.id, role: "assistant", content: reply } });
    return json({ conversationId: convo.id, kind: "email_draft", email, reply });
  }

  const ws = await db.workspace.findUniqueOrThrow({ where: { id: s.workspaceId } });
  const contacts = await db.contact.findMany({ where: { workspaceId: s.workspaceId, email: { not: null } }, select: { email: true }, take: 500 });
  const plan = await planAutomation(getAI(ws.timezone), {
    userRequest: message, timezone: ws.timezone, knownContactEmails: contacts.map((c: { email: string | null }) => c.email!).filter(Boolean),
  });

  if (!plan.ok) {
    const reply = plan.error + (plan.issues?.length ? ` (${plan.issues.join("; ")})` : "");
    await db.aIConversationMessage.create({ data: { conversationId: convo.id, role: "assistant", content: reply } });
    return json({ conversationId: convo.id, kind: "answer", reply });
  }

  const automation = await db.automation.create({
    data: { workspaceId: s.workspaceId, name: plan.definition.name, description: plan.definition.description, status: "DRAFT", definition: plan.definition as object },
  });
  await db.aIConversationMessage.create({
    data: { conversationId: convo.id, role: "assistant", content: `Drafted "${plan.definition.name}" (not active).`, inputTokens: plan.usage.inputTokens, outputTokens: plan.usage.outputTokens },
  });
  await db.auditLog.create({ data: { workspaceId: s.workspaceId, actorId: s.userId, action: "automation.drafted", target: automation.id } });

  return json({ conversationId: convo.id, kind: "draft", automationId: automation.id, preview: plan.preview, warnings: plan.warnings, aiProvider: getAI(ws.timezone).name });
});
