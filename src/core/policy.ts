import type { Action, AutomationDefinition } from "./automation-schema";

export type Autonomy = "MANUAL" | "ASSISTED" | "AUTONOMOUS";

/** Recipients above this count in one action are "bulk communication": always needs explicit approval. */
export const BULK_RECIPIENT_THRESHOLD = 5;

export interface PolicyContext {
  autonomy: Autonomy;
  /** True once the user has explicitly reviewed and activated this automation. */
  activatedByUser: boolean;
}

export type PolicyDecision = { allow: true } | { allow: false; reason: string };

/**
 * Decides whether an action may run now or must wait for a human.
 * - MANUAL: every external send needs approval.
 * - ASSISTED / AUTONOMOUS: only user-activated automations run unattended; per-send approval
 *   and bulk sends always need approval, whatever the level.
 * Internal actions (reminders, reply checks) never need approval.
 */
export function evaluateAction(action: Action, def: AutomationDefinition, ctx: PolicyContext): PolicyDecision {
  const external = action.type === "send_email" || action.type === "send_follow_up";
  if (!external) return { allow: true };

  if (!ctx.activatedByUser) return { allow: false, reason: "Automation has not been activated by the user" };
  if (def.approval.required_before_each_send) return { allow: false, reason: "This automation requires approval before each send" };
  if (action.type === "send_email" && action.to.length > BULK_RECIPIENT_THRESHOLD) {
    return { allow: false, reason: `Bulk communication (${action.to.length} recipients) requires explicit approval` };
  }
  if (ctx.autonomy === "MANUAL") return { allow: false, reason: "Autonomy level is Manual: approval required for every send" };
  return { allow: true };
}

/** An automation may only be activated by a person, never by the AI that drafted it. */
export function canActivate(actor: "user" | "ai", status: string): { ok: boolean; reason?: string } {
  if (actor !== "user") return { ok: false, reason: "Only a user can activate an automation" };
  if (status !== "DRAFT" && status !== "PAUSED") return { ok: false, reason: `Cannot activate from status ${status}` };
  return { ok: true };
}

/** Wording for follow-up n so repeated nudges are not identical. Deterministic and testable. */
const FOLLOW_UP_OPENERS = [
  "Just following up on my earlier message",
  "Gentle reminder about my previous email",
  "Circling back in case my last message got buried",
  "A final check-in regarding my earlier note",
];
export function varyFollowUp(base: string | undefined, attempt: number): string {
  const opener = FOLLOW_UP_OPENERS[(attempt - 1) % FOLLOW_UP_OPENERS.length]!;
  return base ? `${opener}.\n\n${base}` : `${opener}. Could you let me know when you get a chance?`;
}
