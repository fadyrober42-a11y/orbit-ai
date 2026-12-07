import { requireTrial } from "@/lib/trial-access";
import { z } from "zod";
import { db } from "@/lib/db";
import { body, handle, HttpError, json, requireSession } from "@/lib/http";
import { runSlot } from "@/lib/runner";

const Input = z.object({ decision: z.enum(["approve", "reject"]) });

export const POST = handle(async (req, { params }) => {
  const s = await requireSession();
  const { id } = (await params) as { id: string };
  const { decision } = await body(req, Input);
  if (decision === "approve") await requireTrial(s.userId, s.workspaceId);

  // Scoped lookup: another workspace's approval is indistinguishable from a missing one.
  const approval = await db.approvalRequest.findFirst({ where: { id, workspaceId: s.workspaceId }, include: { run: true } });
  if (!approval) throw new HttpError(404, "Approval not found");
  if (approval.status !== "PENDING") throw new HttpError(409, `Already ${approval.status.toLowerCase()}`);

  // Claim atomically so a double-click cannot send twice.
  const claimed = await db.approvalRequest.updateMany({
    where: { id, status: "PENDING" },
    data: { status: decision === "approve" ? "APPROVED" : "REJECTED", decidedAt: new Date() },
  });
  if (claimed.count === 0) throw new HttpError(409, "Already decided");
  await db.auditLog.create({ data: { workspaceId: s.workspaceId, actorId: s.userId, action: `approval.${decision}d`, target: id } });

  if (decision === "reject") {
    await db.automationRun.update({ where: { id: approval.runId }, data: { status: "CANCELLED", finishedAt: new Date() } });
    await db.automation.update({ where: { id: approval.run.automationId }, data: { status: "PAUSED", nextRunAt: null } });
    return json({ ok: true, status: "REJECTED" });
  }
  const outcome = await runSlot(s.workspaceId, approval.run.automationId, approval.run.scheduledFor, { existingRunId: approval.runId, approvedStepIndex: approval.stepIndex });
  return json({ ok: true, status: "APPROVED", outcome });
});

export const GET = handle(async () => {
  const s = await requireSession();
  const items = await db.approvalRequest.findMany({ where: { workspaceId: s.workspaceId, status: "PENDING" }, orderBy: { createdAt: "desc" } });
  return json({ items });
});
