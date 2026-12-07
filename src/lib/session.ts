import { compare, hash } from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { db } from "./db";
import { matchesSessionCredential, sessionCredential } from "./credentials";
import { env } from "./env";

const COOKIE = "orbit_session";
export interface Session {
  userId: string;
  workspaceId: string;
}

const secret = () => new TextEncoder().encode(env().SESSION_SECRET);

export const hashPassword = (p: string) => hash(p, 12);
export const verifyPassword = (p: string, h: string) => compare(p, h);

export async function createSession(s: Session, passwordHash: string | null) {
  const credential = sessionCredential(env().SESSION_SECRET, passwordHash);
  const token = await new SignJWT({ ...s, credential })
    .setProtectedHeader({ alg: "HS256", typ: "orbit-session+jwt" })
    .setAudience("orbit:session").setIssuedAt().setExpirationTime("7d").sign(secret());
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 7 * 86400 });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload, protectedHeader } = await jwtVerify(token, secret(), { audience: "orbit:session", algorithms: ["HS256"] });
    if (protectedHeader.typ !== "orbit-session+jwt" ||
        typeof payload.userId !== "string" || typeof payload.workspaceId !== "string") return null;
    const user = await db.user.findUnique({
      where: { id: payload.userId },
      select: { passwordHash: true, deletedAt: true },
    });
    if (!user || user.deletedAt || !matchesSessionCredential(env().SESSION_SECRET, payload.credential, user.passwordHash)) return null;
    return { userId: payload.userId, workspaceId: payload.workspaceId };
  } catch {
    return null;
  }
}
