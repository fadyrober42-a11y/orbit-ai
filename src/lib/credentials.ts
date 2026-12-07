import { createHmac, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";

const resetAudience = "orbit:password-reset";

function stamp(secret: string, purpose: string, passwordHash: string | null): string {
  return createHmac("sha256", secret).update(purpose).update("\0").update(passwordHash ?? "").digest("base64url");
}

export function sessionCredential(secret: string, passwordHash: string | null) {
  return stamp(secret, "orbit:session-credential", passwordHash);
}

function matchingStamp(received: unknown, expected: string) {
  if (typeof received !== "string" || received.length !== expected.length) return false;
  const bytes = Buffer.from(received);
  return bytes.length === expected.length && timingSafeEqual(bytes, Buffer.from(expected));
}

export function matchesSessionCredential(secret: string, received: unknown, passwordHash: string | null) {
  return matchingStamp(received, sessionCredential(secret, passwordHash));
}

export function issuePasswordReset(secret: string, user: { id: string; passwordHash: string }, windowStart: number) {
  const key = new TextEncoder().encode(secret);
  return new SignJWT({ credential: stamp(secret, resetAudience, user.passwordHash) })
    .setProtectedHeader({ alg: "HS256", typ: "orbit-reset+jwt" })
    .setSubject(user.id)
    .setAudience(resetAudience)
    .setIssuedAt(windowStart)
    .setExpirationTime(windowStart + 30 * 60)
    .sign(key);
}

export async function readPasswordReset(secret: string, token: string, now?: Date) {
  try {
    const { payload, protectedHeader } = await jwtVerify(token, new TextEncoder().encode(secret), {
      audience: resetAudience,
      algorithms: ["HS256"],
      currentDate: now,
    });
    if (protectedHeader.typ !== "orbit-reset+jwt" || !payload.sub || typeof payload.credential !== "string") return null;
    return { userId: payload.sub, credential: payload.credential };
  } catch {
    return null;
  }
}

export function matchesResetCredential(secret: string, credential: string, passwordHash: string) {
  return matchingStamp(credential, stamp(secret, resetAudience, passwordHash));
}
