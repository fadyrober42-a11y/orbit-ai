import { db } from "@/lib/db";
import { handle, HttpError, json } from "@/lib/http";
import { schedulerAuthorized } from "@/lib/job-scheduler";
import { runSlot } from "@/lib/runner";

export const maxDuration = 60;

export const GET = handle(async (request) => {
  if (!schedulerAuthorized(request.headers.get("authorization"))) throw new HttpError(401, "Scheduler authorization required.");
  const due = await db.automation.findMany({
    where: { status: "ACTIVE", nextRunAt: { lte: new Date() }, workspace: { emergencyStop: false } },
    orderBy: { nextRunAt: "asc" }, take: 8,
    select: { id: true, workspaceId: true, nextRunAt: true },
  });
  const results = await Promise.allSettled(due.map((job) => runSlot(job.workspaceId, job.id, job.nextRunAt!, { scheduled: true })));
  return json({ checked: results.length, errors: results.filter((result) => result.status === "rejected").length });
});
