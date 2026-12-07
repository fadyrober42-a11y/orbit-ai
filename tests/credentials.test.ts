import { describe, expect, it } from "vitest";
import { matchesResetCredential, matchesSessionCredential, issuePasswordReset, readPasswordReset, sessionCredential } from "../src/lib/credentials";
import { passwordSchema } from "../src/lib/password-policy";

const secret = "orbit-test-secret-for-credential-rotation";
const user = { id: "test-user", passwordHash: "original-hash" };
const time = 1_800_000_000;

describe("Recovery credentials", () => {
  it("expires after the recovery window and validates the original credential", async () => {
    const token = await issuePasswordReset(secret, user, time);
    const parsed = await readPasswordReset(secret, token, new Date((time + 1) * 1000));
    expect(parsed?.userId).toBe(user.id);
    expect(matchesResetCredential(secret, parsed!.credential, user.passwordHash)).toBe(true);
    expect(matchesResetCredential(secret, parsed!.credential, "replacement-hash")).toBe(false);
    expect(await readPasswordReset(secret, token, new Date((time + 1800) * 1000))).toBeNull();
  });

  it("produces identical credentials for deliveries retried within a window", async () => {
    const token = await issuePasswordReset(secret, user, time);
    expect(await issuePasswordReset(secret, user, time)).toBe(token);
    expect(await issuePasswordReset(secret, user, time + 600)).not.toBe(token);
  });

  it("rejects tokens with another signing key and separates reset and session credentials", async () => {
    const token = await issuePasswordReset(secret, user, time);
    const now = new Date((time + 1) * 1000);
    expect(await readPasswordReset("different-secret", token, now)).toBeNull();
    const parsed = await readPasswordReset(secret, token, now);
    expect(matchesSessionCredential(secret, parsed!.credential, user.passwordHash)).toBe(false);
  });

  it("rejects existing sessions after the underlying password changes", () => {
    const stamp = sessionCredential(secret, user.passwordHash);
    expect(matchesSessionCredential(secret, stamp, user.passwordHash)).toBe(true);
    expect(matchesSessionCredential(secret, stamp, "replacement-hash")).toBe(false);
  });

  it("prevents new passwords from being silently truncated by bcrypt", () => {
    expect(passwordSchema.safeParse("a".repeat(72)).success).toBe(true);
    expect(passwordSchema.safeParse("a".repeat(73)).success).toBe(false);
    expect(passwordSchema.safeParse("é".repeat(37)).success).toBe(false);
  });
});
