import { isSocialAction } from "@/core/social-actions";
import { executeMetaAction } from "./meta";
import { parseAutomationDefinition } from "@/core/automation-schema";
import { executeRun, type CampaignState, type EngineStore, type LogEntry, type RunOutcome } from "@/core/engine";
import { idempotencyKey, nextRun } from "@/core/schedule";
import { db } from "./db";
import { env } from "./env";
import { getBilling } from "./billing";
import { accountTrial } from "@/core/trial";
import { getRegistry } from "./services";

/** Prisma implementation of the engine's storage contract. Always scoped to one workspace. */
class PrismaStore implements EngineStore {
  constructor(private workspaceId: string, private simulation = false) {}

  async getCampaign(automationId: string): Promise<CampaignState | null> {
    const c = await db.followUpCampaign.findFirst({ where: { automationId, workspaceId: this.workspaceId }, orderBy: { id: "desc" } });
    if (!c) return null;
    return {
      recipient: c.recipient, threadId: c.providerThreadId ?? undefined, rfcMessageId: c.rfcMessageId ?? undefined, attempts: c.attempts,
      lastSentAt: c.lastSentAt ?? undefined, repliedAt: c.repliedAt ?? undefined, status: c.status as CampaignState["status"],
    };
  }

  async saveCampaign(automationId: string, c: CampaignState) {
    if (this.simulation) return;
    const data = {
      recipient: c.recipient, providerThreadId: c.threadId ?? null, rfcMessageId: c.rfcMessageId ?? null, attempts: c.attempts,
      lastSentAt: c.lastSentAt ?? null, repliedAt: c.repliedAt ?? null, status: c.status,
    };
    const existing = await db.followUpCampaign.findFirst({ where: { automationId, workspaceId: this.workspaceId } });
    if (existing) {
      await db.followUpCampaign.update({ where: { id: existing.id }, data });
      if (c.attempts > existing.attempts) {
        await db.followUpAttempt.create({ data: { campaignId: existing.id, number: c.attempts, sentAt: c.lastSentAt ?? new Date() } }).catch(() => undefined);
      }
    } else {
      const created = await db.followUpCampaign.create({ data: { ...data, workspaceId: this.workspaceId, automationId } });
      if (c.attempts > 0) await db.followUpAttempt.create({ data: { campaignId: created.id, number: c.attempts, sentAt: c.lastSentAt ?? new Date() } });
    }
  }

  async log(runId: string, e: LogEntry) {
    await db.executionLog.create({
      data: { workspaceId: this.workspaceId, runId, step: e.step, connector: e.connector, ok: e.ok, providerStatus: e.providerStatus, message: e.message, durationMs: e.durationMs, retryCount: e.retryCount ?? 0 },
    });
  }

  async createApproval(runId: string, stepIndex: number, summary: string, payload: unknown) {
    const a = await db.approvalRequest.create({ data: { workspaceId: this.workspaceId, runId, stepIndex, summary, payload: payload as object } });
    return a.id;
  }

  async hasConfirmedSend(key: string) {
    return (await db.sentMessageKey.findUnique({ where: { key } })) !== null;
  }
  async markConfirmedSend(key: string, providerMessageId: string) {
    if (this.simulation) return;
    await db.sentMessageKey.create({ data: { key, workspaceId: this.workspaceId, providerMessageId } });
  }
  async createReminder(title: string, notes?: string) {
    if (this.simulation) return;
    await db.reminder.create({ data: { workspaceId: this.workspaceId, title, notes, dueAt: new Date() } });
  }
  async incrementExecutionCount(automationId: string) {
    if (this.simulation) return 0;
    const a = await db.automation.update({ where: { id: automationId }, data: { executionCount: { increment: 1 } } });
    return a.executionCount;
  }
}

async function resolveAccount(workspaceId: string, connector: string | undefined) {
  if (env().CONNECTOR_MODE === "mock" || !connector || connector === "internal") return { id: "mock-account", self: "me@orbit.local" };
  const acct = await db.connectedAccount.findFirst({ where: { workspaceId, provider: connector, status: "CONNECTED" } });
  if (!acct) throw new Error(`No connected ${connector} account. Connect it on the Integrations page first.`);
  return { id: acct.id, self: acct.externalId ?? "" };
}

export interface ExecuteOptions {
  /** A specific run row to continue (approval resume). Otherwise a new run is created for `slot`. */
  existingRunId?: string;
  approvedStepIndex?: number;
  /** Force sandbox regardless of workspace setting (manual "Test"). */
  forceSandbox?: boolean;
  scheduled?: boolean;
}

/** Runs one scheduled slot of an automation, end to end, persisting the outcome. */
export async function runSlot(workspaceId: string, automationId: string, slot: Date, opts: ExecuteOptions = {}): Promise<RunOutcome | { status: "DUPLICATE" }> {
  const automation = await db.automation.findFirst({ where: { id: automationId, workspaceId }, include: { workspace: true } });
  if (!automation) throw new Error("Automation not found");
  const definition = parseAutomationDefinition(automation.definition);
  if (opts.scheduled && automation.status !== "ACTIVE") return { status: "SKIPPED", reason: "automation is no longer active" };
  if (opts.scheduled) {
    const owners = await db.workspaceMember.findMany({ where: { workspaceId, role: "OWNER" }, select: { user: { select: { createdAt: true, deletedAt: true } } } });
    const hasTrial = owners.some(({ user }) => !user.deletedAt && accountTrial(user.createdAt).active);
    if (!hasTrial && !(await getBilling(workspaceId)).active) {
      await db.automation.updateMany({ where: { id: automationId, workspaceId, status: "ACTIVE" }, data: { status: "PAUSED", nextRunAt: null } });
      return { status: "SKIPPED", reason: "workspace trial has ended" };
    }
  }
  const social = definition.actions.find(isSocialAction);

  let runId: string;
  if (opts.existingRunId) {
    runId = opts.existingRunId;
    await db.automationRun.update({ where: { id: runId }, data: { status: "RUNNING" } });
  } else {
    try {
      const created = await db.automationRun.create({
        data: { workspaceId, automationId, idempotencyKey: idempotencyKey(automationId, slot), scheduledFor: slot, status: "RUNNING", startedAt: new Date(), sandbox: opts.forceSandbox ?? automation.workspace.sandboxMode },
      });
      runId = created.id as string;
    } catch (e: any) {
      if (e?.code === "P2002") return { status: "DUPLICATE" }; // same slot already has a run
      throw e;
    }
  }
  const run = await db.automationRun.findUniqueOrThrow({ where: { id: runId } });

  let outcome: RunOutcome;
  try {
    if (social) {
      if (automation.workspace.emergencyStop) outcome = { status: "SKIPPED", reason: "emergency stop" };
      else if (run.sandbox) {
        await new PrismaStore(workspaceId).log(runId, { step: social.type, connector: social.connector, ok: true, providerStatus: "sandbox", message: "Simulated. Meta was not contacted." });
        outcome = { status: "SUCCEEDED", completed: true };
      } else if (!opts.scheduled || Date.now() - slot.getTime() > 15 * 60_000) {
        outcome = { status: "FAILED", error: "The scheduled publishing window was missed. Review and reschedule.", retryable: false };
      } else {
        const providerId = await executeMetaAction(workspaceId, social);
        await new PrismaStore(workspaceId).log(runId, { step: social.type, connector: social.connector, ok: true, providerStatus: "accepted", message: `Meta accepted ${providerId}` });
        await db.automation.update({ where: { id: automationId }, data: { executionCount: { increment: 1 } } });
        outcome = { status: "SUCCEEDED", completed: true };
      }
    } else {
      const firstMail = definition.actions.find((a) => "connector" in a && a.connector !== "internal");
      const acct = run.sandbox ? { id: "sandbox-account", self: "sandbox@orbit.local" } : await resolveAccount(workspaceId, firstMail && "connector" in firstMail ? firstMail.connector : undefined);
      outcome = await executeRun(
        {
          runId, automationId, definition, accountId: acct.id, selfAddress: acct.self, autonomy: automation.workspace.autonomy,
          activatedByUser: automation.status !== "DRAFT" || opts.forceSandbox === true, sandbox: run.sandbox, emergencyStop: automation.workspace.emergencyStop,
          slot, executionCount: automation.executionCount, approvedStepIndex: opts.approvedStepIndex,
        },
        { registry: getRegistry(), store: new PrismaStore(workspaceId, run.sandbox), now: () => new Date() },
      );
    }
  } catch (e) {
    outcome = { status: "FAILED", error: e instanceof Error ? e.message : String(e), retryable: false };
    await db.executionLog.create({ data: { workspaceId, runId, step: "setup", ok: false, message: outcome.error } });
  }

  const runStatus = outcome.status === "SUCCEEDED" ? "SUCCEEDED" : outcome.status;
  await db.automationRun.update({ where: { id: runId }, data: { status: runStatus, finishedAt: new Date(), error: outcome.status === "FAILED" ? outcome.error : null } });

  if (opts.forceSandbox) return outcome;

  // Update the automation's lifecycle + next scheduled time.
  if (outcome.status === "AWAITING_APPROVAL") {
    await db.automation.update({ where: { id: automationId }, data: { status: "AWAITING_APPROVAL" } });
  } else if (outcome.status === "SUCCEEDED" && outcome.completed) {
    await db.automation.update({ where: { id: automationId }, data: { status: outcome.reason === "expired" ? "EXPIRED" : "COMPLETED", nextRunAt: null } });
  } else if (outcome.status === "FAILED" && !outcome.retryable) {
    await db.automation.update({ where: { id: automationId }, data: { status: "FAILED" } });
  } else if (!opts.forceSandbox) {
    const next = nextRun(definition.trigger, new Date(), slot, definition.conditions.allowed_hours);
    await db.automation.update({ where: { id: automationId }, data: { status: "ACTIVE", nextRunAt: next } });
  }
  return outcome;
}
