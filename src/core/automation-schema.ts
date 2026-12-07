import { InstagramAction, WhatsAppAction, isSocialAction } from "./social-actions";
import { z } from "zod";

/**
 * Strict definition of an automation. AI output is UNTRUSTED until it passes
 * `parseAutomationDefinition` and the business rules in `validateBusinessRules`.
 */

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24h HH:MM");

export const TriggerSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("once"),
    at: z.string().datetime({ offset: true }),
    timezone: z.string().min(1),
  }),
  z.object({
    type: z.literal("interval"),
    every: z.number().int().positive().max(10_000),
    unit: z.enum(["minutes", "hours", "days"]),
    timezone: z.string().min(1),
  }),
  z.object({
    type: z.literal("weekly"),
    weekdays: z.array(z.number().int().min(1).max(7)).min(1), // 1=Mon..7=Sun
    time: hhmm,
    timezone: z.string().min(1),
  }),
  z.object({
    type: z.literal("daily"),
    time: hhmm,
    timezone: z.string().min(1),
  }),
  z.object({
    type: z.literal("webhook"),
    source: z.string().min(1),
  }),
]);

export const ConnectorIdSchema = z.enum(["gmail", "outlook", "internal"]);

export const ActionSchema = z.discriminatedUnion("type", [
  WhatsAppAction, InstagramAction,
  z.object({
    type: z.literal("send_email"),
    connector: z.enum(["gmail", "outlook"]),
    to: z.array(z.string().email()).min(1).max(20),
    subject: z.string().min(1).max(300),
    body: z.string().min(1).max(10_000),
  }),
  z.object({
    type: z.literal("check_email_reply"),
    connector: z.enum(["gmail", "outlook"]),
  }),
  z.object({
    type: z.literal("send_follow_up"),
    connector: z.enum(["gmail", "outlook"]),
    vary_message: z.boolean().default(true),
    body: z.string().min(1).max(10_000).optional(),
  }),
  z.object({
    type: z.literal("create_reminder"),
    connector: z.literal("internal").default("internal"),
    title: z.string().min(1).max(300),
    notes: z.string().max(2000).optional(),
  }),
]);

export const DefinitionSchema = z
  .object({
    name: z.string().min(1).max(120),
    description: z.string().max(1000).optional(),
    trigger: TriggerSchema,
    actions: z.array(ActionSchema).min(1).max(20),
    conditions: z
      .object({
        reply_received: z.boolean().optional(),
        allowed_hours: z.object({ start: hhmm, end: hhmm }).optional(),
      })
      .default({}),
    variables: z.record(z.string(), z.string()).default({}),
    stop_conditions: z
      .object({
        reply_received: z.boolean().optional(),
        maximum_attempts: z.number().int().positive().max(100).optional(),
        expires_at: z.string().datetime({ offset: true }).optional(),
      })
      .default({}),
    approval: z
      .object({
        required_before_activation: z.boolean().default(true),
        required_before_each_send: z.boolean().default(false),
      })
      .default({ required_before_activation: true, required_before_each_send: false }),
    retry: z
      .object({
        max_retries: z.number().int().min(0).max(10).default(3),
        backoff_seconds: z.number().int().min(1).max(3600).default(30),
      })
      .default({ max_retries: 3, backoff_seconds: 30 }),
  })
  .strict();

export type AutomationDefinition = z.infer<typeof DefinitionSchema>;
export type Action = z.infer<typeof ActionSchema>;
export type Trigger = z.infer<typeof TriggerSchema>;

export class DefinitionError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid automation: ${issues.join("; ")}`);
  }
}

export function parseAutomationDefinition(input: unknown): AutomationDefinition {
  const r = DefinitionSchema.safeParse(input);
  if (!r.success) {
    throw new DefinitionError(r.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`));
  }
  validateBusinessRules(r.data);
  return r.data;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Rules a schema cannot express. Throws DefinitionError. */
export function validateBusinessRules(d: AutomationDefinition): void {
  const issues: string[] = [];

  if ("timezone" in d.trigger && !isValidTimeZone(d.trigger.timezone)) {
    issues.push(`trigger.timezone: unknown time zone "${d.trigger.timezone}"`);
  }

  if (d.trigger.type === "interval") {
    const minutes =
      d.trigger.unit === "minutes" ? d.trigger.every : d.trigger.unit === "hours" ? d.trigger.every * 60 : d.trigger.every * 1440;
    if (minutes < 15) issues.push("trigger: interval must be at least 15 minutes (anti-spam safeguard)");
  }

  if (d.actions.some(isSocialAction) &&
      (d.actions.length !== 1 || d.trigger.type !== "once" || !d.approval.required_before_activation)) {
    issues.push("Schedule one WhatsApp message or Instagram image per automation and review it before activation.");
  }

  const sendsExternal = d.actions.some((a) => a.type === "send_email" || a.type === "send_follow_up");
  const hasFollowUp = d.actions.some((a) => a.type === "send_follow_up");

  if (hasFollowUp) {
    if (!d.actions.some((a) => a.type === "check_email_reply") && !d.stop_conditions.reply_received) {
      issues.push("follow-ups need a reply check or stop_conditions.reply_received");
    }
    if (d.stop_conditions.maximum_attempts === undefined) {
      issues.push("stop_conditions.maximum_attempts is required for follow-ups (anti-spam safeguard)");
    }
  }

  if (sendsExternal && d.trigger.type !== "once" && d.stop_conditions.maximum_attempts === undefined && !d.stop_conditions.expires_at) {
    issues.push("recurring outbound messages need maximum_attempts or expires_at");
  }

  if (d.conditions.allowed_hours) {
    const { start, end } = d.conditions.allowed_hours;
    if (start === end) issues.push("conditions.allowed_hours: start and end must differ");
  }

  if (issues.length) throw new DefinitionError(issues);
}

/** Human-readable preview shown to the user before activation (spec section 3). */
export function buildPreview(d: AutomationDefinition) {
  const connectors = [...new Set(d.actions.map((a) => a.connector).filter((c) => c !== "internal"))];
  const recipients = d.actions.flatMap((a) => (a.type === "send_email" ? a.to : a.type === "send_whatsapp" ? [a.to] : []));
  const bodies = d.actions.flatMap((a) =>
    a.type === "send_email" ? [a.body] : a.type === "send_follow_up" && a.body ? [a.body] : [],
  );
  return {
    name: d.name,
    trigger: d.trigger,
    connectors,
    recipients,
    messageContent: bodies,
    conditions: d.conditions,
    stopConditions: d.stop_conditions,
    requiredPermissions: connectors.map((c) => (c === "gmail" ? "gmail.send, gmail.readonly" : c === "whatsapp" ? "whatsapp_business_messaging" : c === "instagram" ? "instagram_business_content_publish" : "Mail.Send, Mail.Read")),
    approvalRequired: d.approval.required_before_activation || d.approval.required_before_each_send,
  };
}
