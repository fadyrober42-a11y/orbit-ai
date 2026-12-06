import { describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import { idempotencyKey, isWithinAllowedHours, missedRuns, nextAllowedInstant, nextRun } from "@/core/schedule";
import { followUpDef } from "./helpers";

describe("scheduling", () => {
  const hours = { start: "09:00", end: "22:00" };
  it("respects allowed hours in the user's time zone", () => {
    expect(isWithinAllowedHours(new Date("2026-12-07T10:00:00Z"), "Africa/Cairo", hours)).toBe(true); // 12:00
    expect(isWithinAllowedHours(new Date("2026-12-07T21:30:00Z"), "Africa/Cairo", hours)).toBe(false); // 23:30
  });
  it("pushes an out-of-window slot to the next window start", () => {
    const n = nextAllowedInstant(new Date("2026-12-07T21:30:00Z"), "Africa/Cairo", hours);
    expect(DateTime.fromJSDate(n, { zone: "Africa/Cairo" }).toFormat("yyyy-MM-dd HH:mm")).toBe("2026-12-08 09:00");
  });
  it("supports overnight windows", () => {
    expect(isWithinAllowedHours(new Date("2026-12-07T23:00:00Z"), "UTC", { start: "22:00", end: "06:00" })).toBe(true);
    expect(isWithinAllowedHours(new Date("2026-12-07T12:00:00Z"), "UTC", { start: "22:00", end: "06:00" })).toBe(false);
  });
  it("steps intervals from the anchor", () => {
    const anchor = new Date("2026-12-07T10:00:00Z");
    const n = nextRun(followUpDef().trigger, anchor, anchor, hours);
    expect(n?.toISOString()).toBe("2026-12-07T13:00:00.000Z");
  });
  it("keeps daily 09:00 at 09:00 local across a DST change", () => {
    const t = { type: "daily" as const, time: "09:00", timezone: "America/New_York" };
    const before = nextRun(t, new Date("2026-03-07T10:00:00Z")); // 05:00 EST on Sat, the day before DST starts (Mar 8, 2026)
    const after = nextRun(t, before!);
    const local = (d: Date) => DateTime.fromJSDate(d, { zone: "America/New_York" }).toFormat("HH:mm");
    expect(local(before!)).toBe("09:00");
    expect(local(after!)).toBe("09:00");
    expect(after!.getTime() - before!.getTime()).toBe(23 * 3600_000); // the day is 23h long
  });
  it("finds the next weekly weekday (Monday)", () => {
    const n = nextRun({ type: "weekly", weekdays: [1], time: "09:00", timezone: "UTC" }, new Date("2026-12-06T12:00:00Z")); // Sunday
    expect(n?.toISOString()).toBe("2026-12-07T09:00:00.000Z");
  });
  it("one-shot returns null once past", () => {
    expect(nextRun({ type: "once", at: "2026-01-01T00:00:00Z", timezone: "UTC" }, new Date("2026-06-01T00:00:00Z"))).toBeNull();
  });
  it("catches up on missed runs but caps the flood", () => {
    const def = followUpDef();
    const last = new Date("2026-12-07T07:00:00Z"); // 09:00 Cairo
    const missed = missedRuns(def, last, new Date("2026-12-07T19:00:00Z"), 1);
    expect(missed).toHaveLength(1);
  });
  it("idempotency key is deterministic per slot", () => {
    const s = new Date("2026-12-07T10:00:00Z");
    expect(idempotencyKey("a1", s)).toBe(idempotencyKey("a1", new Date(s)));
  });
});
