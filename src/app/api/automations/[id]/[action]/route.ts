import { requireTrial } from "@/lib/trial-access";
import { buildPreview, parseAutomationDefinition } from "@/core/automation-schema";
import { canActivate } from "@/core/policy";
import { nextRun } from "@/core/schedule";
import { db } from "@/lib/db";
import { handle, HttpError, json, rateLimit, requireSession } from "@/lib/http";
import { runSlot } from "@/lib/runner";

/** POST /api/automations/:id/(activate|pause|test|run|delete|duplicate) — always workspace-scoped. */
export const POST = handle(async (_req, { params }) => {
  const s = await requireSession();
  const { id, action } = (await params) as { id: string; action: string };
  if (["activate", "test", "run", "duplicate"].includes(action)) await requireTrial(s.userId);
  const a = await db.automation.findFirst({ where: { id, workspaceId: s.workspaceId } });
  if (!a) throw new HttpError(404, "Automation not found");
  const def = parseAutomationDefinition(a.definition);
  const audit = (what: string) => db.auditLog.create({ data: { workspaceId: s.workspaceId, actorId: s.userId, action: what, target: id } });

  switch (action) {
    case "activate": {
      const c = canActivate("user", a.status);
      if (!c.ok) throw new HttpError(409, c.reason ?? "Cannot activate");
      const next = nextRun(def.trigger, new Date(), new Date(), def.conditions.allowed_hours);
      if (!next && def.trigger.type !== "webhook") throw new HttpError(422, "This schedule has no future run time");
      await db.automation.update({ where: { id }, data: { status: "ACTIVE", nextRunAt: next, version: { increment: 1 } } });
      await db.automationVersion.create({ data: { automationId: id, version: a.version + 1, definition: a.definition as object } });
      await audit("automation.activated");
      return json({ ok: true, nextRunAt: next, preview: buildPreview(def) });
    }
    case "pause":
      await db.automation.update({ where: { id }, data: { status: "PAUSED", nextRunAt: null } });
      await audit("automation.paused");
      return json({ ok: true });
    case "test": {
      // Always sandbox: validates and logs the full flow, contacts no provider.
      rateLimit(`test:${s.userId}`, 30, 60_000);
      const outcome = await runSlot(s.workspaceId, id, new Date(), { forceSandbox: true });
      return json({ ok: true, sandbox: true, outcome });
    }
    case "run": {
      // Real run now, subject to workspace sandbox setting and the approval policy.
      rateLimit(`run:${s.userId}`, 10, 60_000);
      if (a.status === "DRAFT") throw new HttpError(409, "Activate this automation (or use Test) before running it");
      const outcome = await runSlot(s.workspaceId, id, new Date());
      await audit("automation.run_manual");
      return json({ ok: true, outcome });
    }
    case "duplicate": {
      const copy = await db.automation.create({ data: { workspaceId: s.workspaceId, name: `${a.name} (copy)`, status: "DRAFT", definition: a.definition as object } });
      return json({ ok: true, id: copy.id }, 201);
    }
    case "delete":
      await db.automation.delete({ where: { id } });
      await audit("automation.deleted");
      return json({ ok: true });
    default:
      throw new HttpError(404, "Unknown action");
  }
});
