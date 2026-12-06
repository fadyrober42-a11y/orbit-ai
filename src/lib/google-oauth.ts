import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { encryptSecret } from "@/core/crypto";
import { db } from "./db";
import { env } from "./env";
import { HttpError } from "./http";
import type { Session } from "./session";

export const gmailSendScope = "https://www.googleapis.com/auth/gmail.send";
export const calendarEventScope = "https://www.googleapis.com/auth/calendar.events.owned";
export type GoogleIntegration = "gmail" | "google_calendar";

const scopesByIntegration = { gmail: gmailSendScope, google_calendar: calendarEventScope };
export const googleStateCookie = "orbit_google_oauth";
export const googleStateLifetime = 600;
const callbackPath = "/api/oauth/google/callback";

const Token = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().positive(),
  scope: z.string(),
});
const Profile = z.object({ email: z.string().email(), email_verified: z.literal(true) });

export function googleOAuthConfig() {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, APP_URL } = env();
  const encryptionKey = Buffer.from(process.env.TOKEN_ENCRYPTION_KEY ?? "", "base64");
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || encryptionKey.length !== 32) return null;
  let origin: URL;
  try {
    origin = new URL(APP_URL);
  } catch {
    return null;
  }
  if (origin.protocol !== "https:" && !(process.env.NODE_ENV !== "production" && origin.hostname === "localhost")) return null;

  return {
    clientId: GOOGLE_CLIENT_ID,
    clientSecret: GOOGLE_CLIENT_SECRET,
    callback: new URL(callbackPath, origin),
  };
}

export async function requireMailAdmin(session: Session) {
  const membership = await db.workspaceMember.findUnique({
    where: { userId_workspaceId: { userId: session.userId, workspaceId: session.workspaceId } },
    select: { role: true },
  });
  if (membership?.role !== "OWNER" && membership?.role !== "ADMIN") {
    throw new HttpError(403, "Only a workspace owner or admin can manage connected accounts.");
  }
}

export function createGoogleAuthorization(config: NonNullable<ReturnType<typeof googleOAuthConfig>>, session: Session, integration: GoogleIntegration) {
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.callback.href,
    response_type: "code",
    scope: ["openid", "email", scopesByIntegration[integration]].join(" "),
    access_type: "offline",
    prompt: "consent",
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  const cookie = encryptSecret(JSON.stringify({
    ...session, integration, state, verifier, expiresAt: Date.now() + googleStateLifetime * 1000,
  }));
  return { url, cookie };
}

export async function storeGoogleAccount(
  config: NonNullable<ReturnType<typeof googleOAuthConfig>>,
  workspaceId: string,
  code: string,
  verifier: string,
  integration: GoogleIntegration,
) {
  const auth = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.callback.href,
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!auth.ok) throw new Error("Google authorization could not be completed.");
  const token = Token.parse(await auth.json());
  if (!token.scope.split(/\s+/).includes(scopesByIntegration[integration])) throw new Error("The requested Google permission was declined.");
  const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${token.access_token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("Google did not confirm the account.");
  const { email } = Profile.parse(await response.json());
  const externalId = email.toLowerCase();
  const scopes = token.scope.split(/\s+/);
  const credential = {
    accessTokenEnc: encryptSecret(token.access_token),
    refreshTokenEnc: encryptSecret(token.refresh_token),
    expiresAt: new Date(Date.now() + token.expires_in * 1000),
  };

  await db.connectedAccount.upsert({
    where: { workspaceId_provider_externalId: { workspaceId, provider: integration, externalId } },
    create: {
      workspaceId, provider: integration, externalId, status: "CONNECTED", scopes,
      credential: { create: credential },
    },
    update: { status: "CONNECTED", scopes, credential: { upsert: { create: credential, update: credential } } },
  });
}
