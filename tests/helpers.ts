import { createRegistry } from "@/connectors/registry";
import { MockMailConnector } from "@/connectors/mock";
import type { CampaignState, EngineStore, LogEntry, RunInput } from "@/core/engine";
import { parseAutomationDefinition } from "@/core/automation-schema";

export class MemoryStore implements EngineStore {
  campaign: CampaignState | null = null;
  logs: LogEntry[] = [];
  approvals: { runId: string; stepIndex: number; summary: string; payload: any }[] = [];
  sent = new Set<string>();
  reminders: string[] = [];
  count = 0;
  async getCampaign() { return this.campaign; }
  async saveCampaign(_id: string, c: CampaignState) { this.campaign = c; }
  async log(_r: string, e: LogEntry) { this.logs.push(e); }
  async createApproval(runId: string, stepIndex: number, summary: string, payload: unknown) {
    this.approvals.push({ runId, stepIndex, summary, payload });
    return `appr-${this.approvals.length}`;
  }
  async hasConfirmedSend(k: string) { return this.sent.has(k); }
  async markConfirmedSend(k: string) { this.sent.add(k); }
  async createReminder(t: string) { this.reminders.push(t); }
  async incrementExecutionCount() { return ++this.count; }
}

export const followUpDef = () =>
  parseAutomationDefinition({
    name: "Professor Email Follow-Up",
    trigger: { type: "interval", every: 3, unit: "hours", timezone: "Africa/Cairo" },
    actions: [
      { type: "check_email_reply", connector: "gmail" },
      { type: "send_follow_up", connector: "gmail", vary_message: true },
    ],
    conditions: { allowed_hours: { start: "09:00", end: "22:00" } },
    stop_conditions: { reply_received: true, maximum_attempts: 4 },
    approval: { required_before_activation: true },
  });

export function setup() {
  const registry = createRegistry("mock");
  const mail = registry.get("gmail") as MockMailConnector;
  const store = new MemoryStore();
  // 12:00 Cairo (UTC+2 in winter) = 10:00Z, inside 09:00-22:00
  let t = new Date("2026-12-07T10:00:00Z");
  const deps = { registry, store, now: () => t, sleep: async () => {} };
  const advance = (h: number) => { t = new Date(t.getTime() + h * 3600_000); };
  const base = (over: Partial<RunInput> = {}): RunInput => ({
    runId: "run1", automationId: "a1", definition: followUpDef(), accountId: "acct1",
    selfAddress: "me@example.com", autonomy: "AUTONOMOUS", activatedByUser: true, sandbox: false,
    emergencyStop: false, slot: new Date(t), executionCount: 0, ...over,
  });
  return { registry, mail, store, deps, advance, base, now: () => t };
}
