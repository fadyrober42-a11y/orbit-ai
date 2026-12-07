import { DateTime } from "luxon";
import { z } from "zod";
import { buildPreview, parseAutomationDefinition } from "@/core/automation-schema";
import { SocialActionSchema } from "@/core/social-actions";
import { requireMailAdmin } from "@/lib/google-oauth";
import { schedulerConfigured } from "@/lib/job-scheduler";
import { requireMetaAccount } from "@/lib/meta";
import { requireTrial } from "@/lib/trial-access";
import { db } from "@/lib/db";
import { body, handle, HttpError, json, rateLimit, requireSession } from "@/lib/http";

export const GET = handle(async () => {
  const s = await requireSession();
  const items = await db.automation.findMany({
    where: { workspaceId: s.workspaceId },
    orderBy: { updatedAt: "desc" },
    include: { runs: { orderBy: { scheduledFor: "desc" }, take: 5, include: { logs: { orderBy: { createdAt: "asc" } } } } },
  });
  const workspace = await db.workspace.findUniqueOrThrow({
    where: { id: s.workspaceId }, select: { sandboxMode: true, timezone: true },
  });
  return json({ items, sandbox: workspace.sandboxMode, timezone: workspace.timezone, scheduler: schedulerConfigured() });
});

const Draft = z.object({
  action: SocialActionSchema,
  schedule: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  timezone: z.string().max(100),
});

export const POST = handle(async (request) => {
  const session = await requireSession();
  await requireTrial(session.userId, session.workspaceId);
  await requireMailAdmin(session);
  rateLimit(`social-drafts:${session.userId}`, 15, 60_000);
  const { action, schedule, timezone } = await body(request, Draft);
  const local = DateTime.fromISO(schedule, { zone: timezone });
  if (!local.isValid || local.toFormat("yyyy-MM-dd'T'HH:mm") !== schedule ||
      local.getPossibleOffsets().length !== 1 || local.toMillis() <= Date.now()) {
    throw new HttpError(400, "Choose a valid future time in your selected time zone.");
  }
  if (local.toMillis() - Date.now() > 30 * 86_400_000) throw new HttpError(400, "Choose a date within the next 30 days.");
  await requireMetaAccount(session.workspaceId, action);
  const name = action.type === "send_whatsapp" ? `WhatsApp · ${action.template}`.slice(0, 120) : `Instagram ${action.format}`;
  const definition = parseAutomationDefinition({ name, trigger: { type: "once", at: local.toISO(), timezone }, actions: [action] });
  const saved = await db.automation.create({ data: { workspaceId: session.workspaceId, name, definition: definition as object } });
  return json({ id: saved.id, preview: buildPreview(definition) }, 201);
});

export const PATCH = handle(async (request) => {
  const session = await requireSession();
  await requireMailAdmin(session);
  const { sandbox } = await body(request, z.object({ sandbox: z.boolean() }));
  await db.workspace.update({ where: { id: session.workspaceId }, data: { sandboxMode: sandbox } });
  return json({ sandbox });
});
