import type { ConnectorRegistry } from "../connectors/registry";
import { ConnectorError, type SendEmailInput } from "../connectors/types";
import type { Action, AutomationDefinition } from "./automation-schema";
import { isSocialAction } from "./social-actions";
import { redact } from "./crypto";
import { evaluateAction, varyFollowUp, type Autonomy } from "./policy";
import { isWithinAllowedHours } from "./schedule";

/**
 * Execution engine. It is storage-agnostic: everything it persists goes through EngineStore,
 * so the same logic runs against Prisma in production and an in-memory store in tests.
 */

export interface CampaignState {
  threadId?: string;
  rfcMessageId?: string;
  recipient: string;
  attempts: number;
  lastSentAt?: Date;
  repliedAt?: Date;
  status: "ACTIVE" | "REPLIED" | "EXHAUSTED" | "EXPIRED" | "CANCELLED";
}

export interface LogEntry {
  step: string;
  connector?: string;
  ok: boolean;
  providerStatus?: string;
  message?: string;
  retryCount?: number;
  durationMs?: number;
}

export interface EngineStore {
  getCampaign(automationId: string): Promise<CampaignState | null>;
  saveCampaign(automationId: string, c: CampaignState): Promise<void>;
  log(runId: string, e: LogEntry): Promise<void>;
  createApproval(runId: string, stepIndex: number, summary: string, payload: unknown): Promise<string>;
  /** True if a send for this idempotency key was already confirmed (prevents duplicates on retry/replay). */
  hasConfirmedSend(key: string): Promise<boolean>;
  markConfirmedSend(key: string, providerMessageId: string): Promise<void>;
  createReminder(title: string, notes?: string): Promise<void>;
  incrementExecutionCount(automationId: string): Promise<number>;
}

export interface RunInput {
  runId: string;
  automationId: string;
  definition: AutomationDefinition;
  accountId: string; // ConnectedAccount reference — never a token
  selfAddress: string;
  autonomy: Autonomy;
  activatedByUser: boolean;
  sandbox: boolean;
  emergencyStop: boolean;
  slot: Date;
  executionCount: number;
  /** Set when resuming a step the user already approved. */
  approvedStepIndex?: number;
}

export type RunOutcome =
  | { status: "SUCCEEDED"; completed: boolean; reason?: string }
  | { status: "SKIPPED"; reason: string }
  | { status: "AWAITING_APPROVAL"; approvalId: string; reason: string }
  | { status: "FAILED"; error: string; retryable: boolean };

export interface EngineDeps {
  registry: ConnectorRegistry;
  store: EngineStore;
  now: () => Date;
  sleep?: (ms: number) => Promise<void>;
}

export async function executeRun(input: RunInput, deps: EngineDeps): Promise<RunOutcome> {
  const { definition: def, runId } = input;
  const { store, now } = deps;
  const tz = "timezone" in def.trigger ? def.trigger.timezone : "UTC";

  if (input.emergencyStop) {
    await store.log(runId, { step: "guard", ok: true, message: "Skipped: emergency stop is active" });
    return { status: "SKIPPED", reason: "emergency stop" };
  }
  if (def.stop_conditions.expires_at && now() >= new Date(def.stop_conditions.expires_at)) {
    await store.log(runId, { step: "guard", ok: true, message: "Automation expired" });
    return { status: "SUCCEEDED", completed: true, reason: "expired" };
  }
  if (!isWithinAllowedHours(now(), tz, def.conditions.allowed_hours)) {
    await store.log(runId, { step: "guard", ok: true, message: "Skipped: outside allowed hours" });
    return { status: "SKIPPED", reason: "outside allowed hours" };
  }

  let campaign = (await store.getCampaign(input.automationId)) ?? null;

  for (let i = 0; i < def.actions.length; i++) {
    const action = def.actions[i]!;
    const stepName = `${i}:${action.type}`;

    if (action.type === "create_reminder") {
      await store.createReminder(action.title, action.notes);
      await store.log(runId, { step: stepName, connector: "internal", ok: true, message: "Reminder created" });
      continue;
    }

    if (isSocialAction(action)) throw new Error("Social actions are handled by the scheduled runner.");

    const connector = deps.registry.getFor(action.connector, input.sandbox);

    if (action.type === "check_email_reply") {
      if (!campaign?.threadId) {
        await store.log(runId, { step: stepName, connector: action.connector, ok: true, message: "No thread yet; nothing to check" });
        continue;
      }
      try {
        const r = await connector.checkReply(input.accountId, {
          threadId: campaign.threadId,
          since: campaign.lastSentAt ?? input.slot,
          selfAddress: input.selfAddress,
        });
        await store.log(runId, { step: stepName, connector: action.connector, ok: true, providerStatus: r.replied ? "reply-found" : "no-reply" });
        if (r.replied && def.stop_conditions.reply_received !== false) {
          campaign = { ...campaign, status: "REPLIED", repliedAt: now() };
          await store.saveCampaign(input.automationId, campaign);
          return { status: "SUCCEEDED", completed: true, reason: "reply received" };
        }
      } catch (e) {
        return fail(e, runId, stepName, action.connector, store);
      }
      continue;
    }

    // ---- external sends: send_email / send_follow_up ----
    if (action.type === "send_follow_up" && !campaign?.recipient) {
      await store.log(runId, { step: stepName, connector: action.connector, ok: false, message: "No original message to follow up on (no campaign recipient)" });
      return { status: "FAILED", error: "No original message to follow up on", retryable: false };
    }
    if (def.stop_conditions.maximum_attempts !== undefined && (campaign?.attempts ?? 0) >= def.stop_conditions.maximum_attempts) {
      if (campaign) await store.saveCampaign(input.automationId, { ...campaign, status: "EXHAUSTED" });
      await store.log(runId, { step: stepName, ok: true, message: "Maximum attempts reached; stopping" });
      return { status: "SUCCEEDED", completed: true, reason: "maximum attempts reached" };
    }

    const approvedAlready = input.approvedStepIndex === i;
    if (!approvedAlready) {
      const decision = evaluateAction(action, def, { autonomy: input.autonomy, activatedByUser: input.activatedByUser });
      if (!decision.allow) {
        const payload = buildSend(action, campaign, (campaign?.attempts ?? 0) + 1);
        const approvalId = await store.createApproval(runId, i, `${action.type} → ${payload.to.join(", ")}: ${payload.subject}`, payload);
        await store.log(runId, { step: stepName, connector: action.connector, ok: true, message: `Awaiting approval: ${decision.reason}` });
        return { status: "AWAITING_APPROVAL", approvalId, reason: decision.reason };
      }
    }

    const attemptNo = (campaign?.attempts ?? 0) + 1;
    const key = `${input.automationId}:${input.slot.toISOString()}:${i}`;
    if (await store.hasConfirmedSend(key)) {
      await store.log(runId, { step: stepName, connector: action.connector, ok: true, message: "Duplicate prevented: this slot was already sent" });
      continue;
    }

    const payload = buildSend(action, campaign, attemptNo);
    const started = now().getTime();
    let retries = 0;
    for (;;) {
      try {
        const res = await connector.sendEmail(input.accountId, payload);
        // The provider confirmed — only now do we record success.
        await store.markConfirmedSend(key, res.providerMessageId);
        campaign = {
          recipient: payload.to[0] ?? campaign?.recipient ?? "",
          threadId: res.threadId,
          rfcMessageId: res.rfcMessageId ?? campaign?.rfcMessageId,
          attempts: attemptNo,
          lastSentAt: now(),
          status: "ACTIVE",
        };
        await store.saveCampaign(input.automationId, campaign);
        await store.log(runId, {
          step: stepName,
          connector: action.connector,
          ok: true,
          providerStatus: res.providerStatus,
          retryCount: retries,
          durationMs: now().getTime() - started,
          message: input.sandbox ? "Sandbox: simulated, nothing was sent" : `Provider confirmed message ${res.providerMessageId}`,
        });
        break;
      } catch (e) {
        const retryable = e instanceof ConnectorError && e.retryable;
        if (retryable && retries < def.retry.max_retries) {
          retries++;
          await (deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))))(def.retry.backoff_seconds * 1000 * 2 ** (retries - 1));
          continue;
        }
        return fail(e, runId, stepName, action.connector, store, retries);
      }
    }
  }

  const count = await store.incrementExecutionCount(input.automationId);
  const max = def.stop_conditions.maximum_attempts;
  const done = def.trigger.type === "once" || (max !== undefined && count >= max);
  return { status: "SUCCEEDED", completed: done };
}

function buildSend(action: Action, campaign: CampaignState | null, attemptNo: number): SendEmailInput {
  if (action.type === "send_email") {
    return { to: action.to, subject: action.subject, body: action.body };
  }
  if (action.type === "send_follow_up") {
    const body = action.vary_message ? varyFollowUp(action.body, attemptNo) : (action.body ?? "Following up on my previous message.");
    return {
      to: campaign ? [campaign.recipient] : [],
      subject: "Re: follow-up",
      body,
      threadId: campaign?.threadId,
      inReplyToRfcId: campaign?.rfcMessageId,
    };
  }
  throw new Error("Not a send action");
}

async function fail(e: unknown, runId: string, step: string, connector: string, store: EngineStore, retries = 0): Promise<RunOutcome> {
  const message = redact(e instanceof Error ? e.message : String(e));
  const providerStatus = e instanceof ConnectorError ? e.providerStatus : undefined;
  await store.log(runId, { step, connector, ok: false, providerStatus, message, retryCount: retries });
  return { status: "FAILED", error: message, retryable: e instanceof ConnectorError && e.retryable };
}
