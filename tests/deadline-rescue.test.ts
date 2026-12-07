import { describe, expect, it } from "vitest";
import { planDeadlineRescue } from "../src/core/deadline-rescue";

const input = {
  delivery: "2026-12-11T16:00",
  reply: "2026-12-11T15:00",
  workHours: 2.5,
  timezone: "Africa/Cairo",
};
const now = new Date("2026-12-10T10:00:00Z");

describe("Deadline Rescue", () => {
  it("works back from delivery and flags a reply that arrives too late", () => {
    const plan = planDeadlineRescue(input, now);
    expect(plan.cutoff.toISOString()).toBe("2026-12-11T11:30:00.000Z");
    expect(plan.replyTooLate).toBe(true);
    expect(plan.cutoffPassed).toBe(false);
    expect(plan.reminderDraft).toMatchObject({
      start: "2026-12-11T12:30:00.000+02:00",
      end: "2026-12-11T12:45:00.000+02:00",
      timezone: input.timezone,
    });
  });

  it("allows a reply exactly at the cutoff", () => {
    expect(planDeadlineRescue({ ...input, reply: "2026-12-11T13:30" }, now).replyTooLate).toBe(false);
  });

  it("omits a reminder after its time and marks an elapsed cutoff", () => {
    const plan = planDeadlineRescue(input, new Date("2026-12-11T11:30:00Z"));
    expect(plan.cutoffPassed).toBe(true);
    expect(plan.reminderDraft).toBeUndefined();
  });

  it("rejects a delivery deadline in the past and an unsupported work estimate", () => {
    expect(() => planDeadlineRescue(input, new Date("2026-12-11T14:00:00Z"))).toThrow("in the future");
    expect(() => planDeadlineRescue({ ...input, workHours: 2.3 }, now)).toThrow("half-hour increments");
  });

  it.each(["2027-03-14T02:30", "2027-11-07T01:30"])("rejects a skipped or repeated local time %s", (reply) => {
    expect(() => planDeadlineRescue({
      ...input, timezone: "America/New_York", delivery: "2027-11-08T16:00", reply,
    }, now)).toThrow("unambiguous");
  });
});
