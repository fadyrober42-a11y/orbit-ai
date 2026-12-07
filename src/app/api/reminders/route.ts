import { z } from "zod";
import { db } from "@/lib/db";
import { body, handle, HttpError, json, rateLimit, requireSession } from "@/lib/http";
import { requireTrial } from "@/lib/trial-access";

const Create = z.object({ id: z.string().uuid(), title: z.string().trim().min(1).max(250), dueAt: z.string().datetime({ offset: true }) });
const Complete = z.object({ id: z.string().min(1).max(100) });

export const GET = handle(async () => {
  const session = await requireSession();
  const reminders = await db.reminder.findMany({
    where: { workspaceId: session.workspaceId, status: { in: ["PENDING", "SNOOZED", "DELIVERED"] } },
    orderBy: { dueAt: "asc" }, take: 30,
    select: { id: true, title: true, dueAt: true },
  });
  return json({ reminders });
});

export const POST = handle(async (request) => {
  const session = await requireSession();
  await requireTrial(session.userId, session.workspaceId);
  rateLimit(`reminders:${session.userId}`, 20, 60_000);
  const { id, title, dueAt } = await body(request, Create);
  const due = new Date(dueAt);
  if (due.getTime() <= Date.now()) throw new HttpError(400, "Choose a future reminder time.");
  await db.reminder.createMany({ data: { id, workspaceId: session.workspaceId, title, dueAt: due }, skipDuplicates: true });
  const saved = await db.reminder.findFirst({ where: { id, workspaceId: session.workspaceId, title, dueAt: due }, select: { id: true } });
  if (!saved) throw new HttpError(409, "This reminder couldn’t be saved. Start a new draft.");
  return json({ id: saved.id }, 201);
});

export const PATCH = handle(async (request) => {
  const session = await requireSession();
  const { id } = await body(request, Complete);
  const result = await db.reminder.updateMany({
    where: { id, workspaceId: session.workspaceId, status: { in: ["PENDING", "SNOOZED", "DELIVERED", "DONE"] } },
    data: { status: "DONE" },
  });
  if (!result.count) throw new HttpError(404, "Reminder not found.");
  return json({ ok: true });
});
