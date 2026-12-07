import { describe, expect, it } from "vitest";
import { accountTrial } from "../src/core/trial";
import { draftReminderCommand } from "../src/ai/reminder-command";
import { authoritativeGoogleEmail } from "../src/lib/google-recovery";

describe("Orbit trial", () => {
  it("provides thirty days from signup and ends at the exact cutoff", () => {
    const created = new Date("2026-12-09T12:00:00Z");
    expect(accountTrial(created, created)).toMatchObject({ daysLeft: 30, active: true });
    const cutoff = new Date("2027-01-08T12:00:00Z");
    expect(accountTrial(created, cutoff)).toEqual({ daysLeft: 0, active: false, endsAt: cutoff });
  });

  it("gives accounts created before rollout a fresh trial", () => {
    expect(accountTrial(new Date("2026-01-01T00:00:00Z"), new Date("2026-12-08T00:00:00Z")).daysLeft).toBe(30);
  });
});

describe("Assistant reminders", () => {
  const now = new Date("2026-12-09T10:00:00Z");
  it("drafts a one-time reminder in the user's time zone", () => {
    expect(draftReminderCommand("Remind me to check in with Maya tomorrow at 6 PM", "Africa/Cairo", now))
      .toMatchObject({ kind: "draft", draft: { title: "check in with Maya", dueAt: "2026-12-10T18:00:00.000+02:00" } });
  });

  it("preserves the reminder when asking AM or PM, and leaves repeats to the automation planner", () => {
    expect(draftReminderCommand("Remind me to call Maya tomorrow at 6", "Africa/Cairo", now))
      .toMatchObject({ kind: "clarify", choices: { PM: "Remind me to call Maya tomorrow at 6 PM" } });
    expect(draftReminderCommand("Remind me to call Maya every week", "Africa/Cairo", now)).toBeNull();
  });
});

describe("Recovery email authority", () => {
  it("accepts verified Gmail and the matching Google-hosted domain only", () => {
    expect(authoritativeGoogleEmail({ email: "Example@gmail.com", email_verified: true })).toBe("example@gmail.com");
    expect(authoritativeGoogleEmail({ email: "user@gmail.com", email_verified: false })).toBeNull();
    expect(authoritativeGoogleEmail({ email: "user@example.com", email_verified: true })).toBeNull();
    expect(authoritativeGoogleEmail({ email: "user@example.com", email_verified: true, hd: "example.com" })).toBe("user@example.com");
  });
});
