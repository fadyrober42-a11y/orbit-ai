import { describe, expect, it } from "vitest";
import { executeRun } from "@/core/engine";
import { parseAutomationDefinition } from "@/core/automation-schema";
import { setup } from "./helpers";

const seed = (s: ReturnType<typeof setup>) => {
  s.store.campaign = { recipient: "prof@uni.edu", threadId: "t-1", rfcMessageId: "<orig@x>", attempts: 1, lastSentAt: new Date("2026-12-07T07:00:00Z"), status: "ACTIVE" };
};

describe("execution engine", () => {
  it("sends a follow-up in the same thread, logging the provider confirmation", async () => {
    const s = setup(); seed(s);
    const out = await executeRun(s.base(), s.deps);
    expect(out.status).toBe("SUCCEEDED");
    expect(s.mail.sent).toHaveLength(1);
    expect(s.mail.sent[0]!.threadId).toBe("t-1");
    expect(s.mail.sent[0]!.inReplyToRfcId).toBe("<orig@x>");
    expect(s.store.campaign?.attempts).toBe(2);
    expect(s.store.logs.some((l) => l.providerStatus === "mock-200" && l.ok)).toBe(true);
  });

  it("varies the wording of each follow-up", async () => {
    const s = setup(); seed(s);
    await executeRun(s.base({ slot: new Date("2026-12-07T10:00:00Z") }), s.deps);
    s.advance(3);
    await executeRun(s.base({ slot: new Date("2026-12-07T13:00:00Z") }), s.deps);
    expect(s.mail.sent[0]!.body).not.toBe(s.mail.sent[1]!.body);
  });

  it("stops automatically when a reply is detected and sends nothing", async () => {
    const s = setup(); seed(s);
    s.mail.simulateReply("t-1");
    const out = await executeRun(s.base(), s.deps);
    expect(out).toMatchObject({ status: "SUCCEEDED", completed: true, reason: "reply received" });
    expect(s.mail.sent).toHaveLength(0);
    expect(s.store.campaign?.status).toBe("REPLIED");
  });

  it("stops at maximum attempts", async () => {
    const s = setup(); seed(s); s.store.campaign!.attempts = 4;
    const out = await executeRun(s.base(), s.deps);
    expect(out).toMatchObject({ status: "SUCCEEDED", completed: true, reason: "maximum attempts reached" });
    expect(s.mail.sent).toHaveLength(0);
    expect(s.store.campaign?.status).toBe("EXHAUSTED");
  });

  it("skips outside allowed hours", async () => {
    const s = setup(); seed(s); s.advance(12); // 22:00Z = 00:00 Cairo
    const out = await executeRun(s.base(), s.deps);
    expect(out).toMatchObject({ status: "SKIPPED" });
    expect(s.mail.sent).toHaveLength(0);
  });

  it("prevents duplicate sends for the same slot", async () => {
    const s = setup(); seed(s);
    const input = s.base();
    await executeRun(input, s.deps);
    s.store.campaign!.attempts = 1; // simulate a replayed job
    await executeRun(input, s.deps);
    expect(s.mail.sent).toHaveLength(1);
  });

  it("retries retryable provider errors with backoff then succeeds", async () => {
    const s = setup(); seed(s); s.mail.failNext = 2;
    const out = await executeRun(s.base(), s.deps);
    expect(out.status).toBe("SUCCEEDED");
    expect(s.mail.sent).toHaveLength(1);
    expect(s.store.logs.find((l) => l.providerStatus === "mock-200")?.retryCount).toBe(2);
  });

  it("fails (and never claims success) when retries are exhausted", async () => {
    const s = setup(); seed(s); s.mail.failNext = 10;
    const out = await executeRun(s.base(), s.deps);
    expect(out.status).toBe("FAILED");
    expect(s.store.campaign?.attempts).toBe(1); // unchanged
    expect(s.store.logs.some((l) => l.ok === false)).toBe(true);
  });

  it("emergency stop prevents execution", async () => {
    const s = setup(); seed(s);
    const out = await executeRun(s.base({ emergencyStop: true }), s.deps);
    expect(out.status).toBe("SKIPPED");
    expect(s.mail.sent).toHaveLength(0);
  });

  it("sandbox mode never contacts the provider and says so", async () => {
    const s = setup(); seed(s);
    const out = await executeRun(s.base({ sandbox: true }), s.deps);
    expect(out.status).toBe("SUCCEEDED");
    expect(s.mail.sent).toHaveLength(0);
    expect(s.store.logs.some((l) => l.providerStatus === "sandbox-simulated" && /nothing was sent/.test(l.message ?? ""))).toBe(true);
  });

  it("fails a follow-up that has no original message", async () => {
    const s = setup();
    const out = await executeRun(s.base(), s.deps);
    expect(out).toMatchObject({ status: "FAILED", retryable: false });
  });
});

describe("approvals & autonomy", () => {
  it("MANUAL level holds every send for approval", async () => {
    const s = setup(); seed(s);
    const out = await executeRun(s.base({ autonomy: "MANUAL" }), s.deps);
    expect(out.status).toBe("AWAITING_APPROVAL");
    expect(s.mail.sent).toHaveLength(0);
    expect(s.store.approvals[0]!.payload.to).toEqual(["prof@uni.edu"]);
  });
  it("an approved step then sends exactly what was approved", async () => {
    const s = setup(); seed(s);
    const out = await executeRun(s.base({ autonomy: "MANUAL", approvedStepIndex: 1 }), s.deps);
    expect(out.status).toBe("SUCCEEDED");
    expect(s.mail.sent).toHaveLength(1);
  });
  it("unactivated automations never send", async () => {
    const s = setup(); seed(s);
    const out = await executeRun(s.base({ activatedByUser: false }), s.deps);
    expect(out.status).toBe("AWAITING_APPROVAL");
    expect(s.mail.sent).toHaveLength(0);
  });
  it("required_before_each_send forces approval even at AUTONOMOUS", async () => {
    const s = setup(); seed(s);
    const def = parseAutomationDefinition({ ...s.base().definition, approval: { required_before_activation: true, required_before_each_send: true } });
    const out = await executeRun(s.base({ definition: def }), s.deps);
    expect(out.status).toBe("AWAITING_APPROVAL");
  });
  it("bulk sends (>5 recipients) always need approval", async () => {
    const s = setup();
    const to = Array.from({ length: 6 }, (_, i) => `p${i}@x.com`);
    const def = parseAutomationDefinition({
      name: "Bulk", trigger: { type: "once", at: "2026-12-07T10:30:00Z", timezone: "UTC" },
      actions: [{ type: "send_email", connector: "gmail", to, subject: "Hi", body: "Hello" }],
    });
    const out = await executeRun(s.base({ definition: def }), s.deps);
    expect(out.status).toBe("AWAITING_APPROVAL");
  });
  it("runs reminders without approval", async () => {
    const s = setup();
    const def = parseAutomationDefinition({
      name: "R", trigger: { type: "daily", time: "09:00", timezone: "UTC" },
      actions: [{ type: "create_reminder", title: "Submit report" }],
    });
    const out = await executeRun(s.base({ definition: def, autonomy: "MANUAL" }), s.deps);
    expect(out.status).toBe("SUCCEEDED");
    expect(s.store.reminders).toEqual(["Submit report"]);
  });
});
