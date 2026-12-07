import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { calendarFeed, calendarFile } from "../src/core/calendar-file";
import { parseAutomationDefinition } from "../src/core/automation-schema";
import { isAutomationRequest } from "../src/ai/conversation";
import { MockAIProvider } from "../src/ai/mock";
import { planAutomation } from "../src/ai/planner";
import { validBillingSignature } from "../src/lib/billing";

const event = { title: "Call Maya, today\nhello", start: "2026-12-08T19:00:00+02:00", end: "2026-12-08T19:05:00+02:00" };
const at = new Date("2026-12-08T10:00:00Z");

describe("connected Orbit", () => {
  it("keeps chat and automation requests distinct and honors the requested reminder time", async () => {
    expect(isAutomationRequest("Help me plan a study week")).toBe(false);
    const userRequest = "Remind me to read every day at 18:45";
    expect(isAutomationRequest(userRequest)).toBe(true);
    expect(await planAutomation(new MockAIProvider("Africa/Cairo"), { userRequest, timezone: "Africa/Cairo" }))
      .toMatchObject({ ok: true, definition: { trigger: { type: "daily", time: "18:45", timezone: "Africa/Cairo" } } });
  });
  it("writes a calendar file with exact UTC times and escapes multi-line titles", () => {
    const ics = calendarFile(event, "id", true, at);
    expect(ics).toContain("DTSTART:20261208T170000Z\r\n");
    expect(ics).toContain("SUMMARY:Call Maya\\, today\\nhello\r\n");
    expect(ics).toContain("BEGIN:VALARM");
    expect(calendarFeed([{ ...event, uid: "x" }], at)).toContain("UID:x@orbit");
  });
  it("requires WhatsApp consent and limits social automation to one-time activation", () => {
    const action = { type: "send_whatsapp", connector: "whatsapp", accountId: "example", to: "+201234567890", template: "hello_world", language: "en_US", consent: true };
    const input = { name: "Hello", trigger: { type: "once", at: event.start, timezone: "Africa/Cairo" }, actions: [action] };
    expect(parseAutomationDefinition(input).actions).toHaveLength(1);
    expect(() => parseAutomationDefinition({ ...input, actions: [{ ...action, consent: false }] })).toThrow();
    expect(() => parseAutomationDefinition({ ...input, trigger: { type: "daily", time: "18:00", timezone: "Africa/Cairo" } })).toThrow();
  });
  it("recognizes signed Paddle messages within the stated timestamp window", () => {
    const rawBody = '{"event_type":"subscription.updated"}';
    const timestamp = Math.floor(at.getTime() / 1000);
    const secret = "local-test-signing-secret";
    const auth = createHmac("sha256", secret).update(`${timestamp}:${rawBody}`).digest("hex");
    const header = `ts=${timestamp};h1=${auth}`;
    expect(validBillingSignature(rawBody, header, secret, at.getTime())).toBe(true);
    expect(validBillingSignature(rawBody, header, secret, at.getTime() + 6000)).toBe(false);
  });
});
