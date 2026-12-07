import { z } from "zod";
import { IANAZone } from "luxon";
import { draftCalendarCommand } from "@/ai/calendar-command";
import { draftEmailCommand } from "@/ai/email-command";
import { GatewayQuotaError } from "@/lib/gateway-budget";
import { MockAIProvider } from "@/ai/mock";
import { planAutomation } from "@/ai/planner";
import { assistantGuide, conversationReply, isAutomationRequest } from "@/ai/conversation";
import { draftReminderCommand } from "@/ai/reminder-command";
import { requireTrial } from "@/lib/trial-access";
import { db } from "@/lib/db";
import { body, handle, HttpError, json, rateLimit, requireSession } from "@/lib/http";
import { getAI } from "@/lib/services";

const Input = z.object({ message: z.string().min(1).max(2000), conversationId: z.string().optional(), timezone: z.string().max(100).optional() });

/**
 * Turns a natural-language request into a DRAFT automation plus a preview. Nothing is activated
 * and nothing is sent: activation is a separate, explicit user action.
 */
export const POST = handle(async (req) => {
  const s = await requireSession();
  await requireTrial(s.userId, s.workspaceId);
  rateLimit(`assistant:${s.userId}`, 20, 60_000);
  const { message, conversationId, timezone } = await body(req, Input);

  const convo = conversationId
    ? await db.aIConversation.findFirst({ where: { id: conversationId, workspaceId: s.workspaceId } })
    : await db.aIConversation.create({ data: { workspaceId: s.workspaceId, title: message.slice(0, 60) } });
  if (!convo) return json({ error: "Conversation not found" }, 404);

  await db.aIConversationMessage.create({ data: { conversationId: convo.id, role: "user", content: message } });

  const person = /^(?:help me (?:check in with|write a check-in to)) ([^\n@]{1,70})[.!?]?$/i.exec(message.trim())?.[1]?.replace(/[.!?]+$/, "").trim();
  const email = person
    ? { to: "", subject: "Checking in", message: `Hi ${person}, I was thinking of you and wanted to see how you’re doing. I’d love to catch up when you have time.` }
    : draftEmailCommand(message);
  if (email) {
    const reply = person ? "Here’s a draft you can personalize. Add their address when you’re ready." : "I drafted the email. Add a subject and review it before sending.";
    await db.aIConversationMessage.create({ data: { conversationId: convo.id, role: "assistant", content: reply } });
    return json({ conversationId: convo.id, kind: "email_draft", email, reply });
  }

  const ws = await db.workspace.findUniqueOrThrow({ where: { id: s.workspaceId } });
  const zone = timezone && IANAZone.isValidZone(timezone) ? timezone : ws.timezone;
  const reminder = draftReminderCommand(message, zone);
  if (reminder) {
    const reply = reminder.kind === "draft" ? "I can keep track of that. Review the time and save the reminder." : reminder.reply;
    await db.aIConversationMessage.create({ data: { conversationId: convo.id, role: "assistant", content: reply } });
    return json(reminder.kind === "draft"
      ? { conversationId: convo.id, kind: "reminder_draft", reminder: reminder.draft, reply }
      : { conversationId: convo.id, kind: "reminder_clarify", choices: reminder.choices, reply });
  }
  const calendar = draftCalendarCommand(message, zone);
  if (calendar) {
    const reply = calendar.kind === "draft"
      ? "Review the date and time. I’ll add the event after you confirm."
      : calendar.reply;
    await db.aIConversationMessage.create({ data: { conversationId: convo.id, role: "assistant", content: reply } });
    return calendar.kind === "draft"
      ? json({ conversationId: convo.id, kind: "calendar_draft", calendar: calendar.draft, reply })
      : json({ conversationId: convo.id, kind: "calendar_clarify", choices: calendar.choices, reply });
  }

  const provider = getAI(zone, s.userId);
  if (!isAutomationRequest(message) || /whatsapp|instagram/i.test(message)) {
    const history = await db.aIConversationMessage.findMany({
      where: { conversationId: convo.id, role: { in: ["user", "assistant"] } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 12, select: { role: true, content: true },
    });
    const messages = history.reverse().slice(history[0]?.role === "assistant" ? 1 : 0)
      .map(({ role, content }) => ({ role: role === "user" ? "user" as const : "assistant" as const, content }));
    const answer = /whatsapp|instagram|apple calendar/i.test(message)
      ? { text: assistantGuide(message), inputTokens: 0, outputTokens: 0, model: "built-in" }
      : await conversationReply(provider, messages, message).catch((error) => {
        if (error instanceof GatewayQuotaError) throw new HttpError(429, error.message);
        throw new HttpError(503, "Orbit’s AI provider couldn’t answer just now. Reminders and Calendar commands are still available.");
      });
    const reply = answer.text.trim() || assistantGuide(message);
    await db.aIConversationMessage.create({ data: { conversationId: convo.id, role: "assistant", content: reply, inputTokens: answer.inputTokens, outputTokens: answer.outputTokens } });
    return json({ conversationId: convo.id, kind: "answer", reply, assistantMode: answer.model === "built-in" ? "built-in" : "AI" });
  }
  const contacts = await db.contact.findMany({ where: { workspaceId: s.workspaceId, email: { not: null } }, select: { email: true }, take: 500 });
  const options = {
    userRequest: message, timezone: zone, knownContactEmails: contacts.map((c: { email: string | null }) => c.email!).filter(Boolean),
  };
  let planner = provider;
  let plan;
  try { plan = await planAutomation(planner, options); }
  catch {
    planner = new MockAIProvider(zone);
    plan = await planAutomation(planner, options);
  }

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

  return json({ conversationId: convo.id, kind: "draft", automationId: automation.id, preview: plan.preview, warnings: plan.warnings, aiProvider: planner.name });
});
