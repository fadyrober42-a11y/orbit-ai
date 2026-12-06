import { db } from "@/lib/db";
import { handle, json, requireSession } from "@/lib/http";

/** Minutes of manual effort we credit per successful run. A stated assumption, shown in the UI. */
const MINUTES_SAVED_PER_RUN = 2;

/** Every number below is computed from stored data. Nothing is hardcoded or invented. */
export const GET = handle(async () => {
  const s = await requireSession();
  const w = s.workspaceId;
  const weekAgo = new Date(Date.now() - 7 * 86400_000);

  const [workspace, active, pendingReminders, succeeded, failed, pendingApprovals, recentRuns, failedRuns, sendLogs, upcoming] = await Promise.all([
    db.workspace.findUniqueOrThrow({ where: { id: w } }),
    db.automation.count({ where: { workspaceId: w, status: "ACTIVE" } }),
    db.reminder.count({ where: { workspaceId: w, status: "PENDING" } }),
    db.automationRun.count({ where: { workspaceId: w, status: "SUCCEEDED", startedAt: { gte: weekAgo } } }),
    db.automationRun.count({ where: { workspaceId: w, status: "FAILED", startedAt: { gte: weekAgo } } }),
    db.approvalRequest.findMany({ where: { workspaceId: w, status: "PENDING" }, orderBy: { createdAt: "desc" }, take: 10 }),
    db.automationRun.findMany({ where: { workspaceId: w, status: "SUCCEEDED" }, orderBy: { startedAt: "desc" }, take: 5, include: { automation: { select: { name: true } } } }),
    db.automationRun.findMany({ where: { workspaceId: w, status: "FAILED" }, orderBy: { startedAt: "desc" }, take: 5, include: { automation: { select: { name: true } } } }),
    db.executionLog.findMany({ where: { workspaceId: w, ok: true, createdAt: { gte: weekAgo }, OR: [{ step: { endsWith: ":send_email" } }, { step: { endsWith: ":send_follow_up" } }] }, select: { providerStatus: true } }),
    db.automation.findMany({ where: { workspaceId: w, status: "ACTIVE", nextRunAt: { not: null } }, orderBy: { nextRunAt: "asc" }, take: 5, select: { id: true, name: true, nextRunAt: true } }),
  ]);

  // Real sends were confirmed by a live provider; mock/sandbox ones are counted separately and never as "sent".
  const simulated = sendLogs.filter((l: { providerStatus: string | null }) => /^(mock|sandbox)/.test(l.providerStatus ?? "")).length;
  const messagesSent = sendLogs.length - simulated;

  return json({
    mode: { sandbox: workspace.sandboxMode, emergencyStop: workspace.emergencyStop, autonomy: workspace.autonomy },
    cards: {
      activeAutomations: active,
      messagesSent,
      simulatedMessages: simulated,
      tasksCompleted: succeeded,
      pendingReminders,
      estimatedMinutesSaved: succeeded * MINUTES_SAVED_PER_RUN,
      minutesSavedAssumption: `${MINUTES_SAVED_PER_RUN} min per successful run`,
      successRate: succeeded + failed === 0 ? null : Math.round((succeeded / (succeeded + failed)) * 100),
    },
    pendingApprovals,
    recentCompleted: recentRuns.map((r: { id: string; finishedAt: Date | null; automation: { name: string } }) => ({ id: r.id, name: r.automation.name, at: r.finishedAt })),
    recentFailed: failedRuns.map((r: { id: string; finishedAt: Date | null; error: string | null; automation: { name: string } }) => ({ id: r.id, name: r.automation.name, at: r.finishedAt, error: r.error })),
    upcoming,
  });
});
