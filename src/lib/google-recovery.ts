import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import { encryptSecret, decryptSecret } from "@/core/crypto";
import { googleOAuthConfig, googleStateLifetime } from "./google-oauth";
import { issuePasswordReset } from "./credentials";
import { db } from "./db";
import { env } from "./env";

export const recoveryStateCookie = "orbit_google_recovery";
export const recoveryGrantCookie = "orbit_reset_grant";
const grantPath = "/api/auth/reset-password";
const jwks = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const State = z.object({ state: z.string(), verifier: z.string(), nonce: z.string(), created: z.number() });

export const recoveryCookieOptions = (path: string, maxAge: number, secure: boolean) => ({
  path, httpOnly: true, sameSite: "lax" as const, secure, maxAge,
});
export const recoveryGrantOptions = (maxAge: number, secure = process.env.NODE_ENV === "production") =>
  recoveryCookieOptions(grantPath, maxAge, secure);

type Config = NonNullable<ReturnType<typeof googleOAuthConfig>>;

export function startGoogleRecovery(config: Config) {
  const generate = () => randomBytes(32).toString("base64url");
  const state = { state: `recover.${generate()}`, verifier: generate(), nonce: generate(), created: Date.now() };
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: config.clientId, redirect_uri: config.callback.href, response_type: "code",
    scope: "openid email", prompt: "select_account", state: state.state, nonce: state.nonce,
    code_challenge: createHash("sha256").update(state.verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  return { url, cookie: encryptSecret(JSON.stringify(state)) };
}

export function authoritativeGoogleEmail(claims: { email?: unknown; email_verified?: unknown; hd?: unknown }) {
  if (claims.email_verified !== true || typeof claims.email !== "string") return null;
  const parsed = z.string().email().safeParse(claims.email.toLowerCase());
  if (!parsed.success) return null;
  const domain = parsed.data.split("@").at(-1);
  const hostedDomain = typeof claims.hd === "string" ? claims.hd.toLowerCase() : undefined;
  return domain === "gmail.com" || domain === hostedDomain ? parsed.data : null;
}

export async function finishGoogleRecovery(config: Config, params: URLSearchParams, cookie?: string) {
  const code = params.get("code");
  if (!cookie || !code || params.has("error")) return null;
  const state = State.parse(JSON.parse(decryptSecret(cookie)));
  if (state.state !== params.get("state") || state.created + googleStateLifetime * 1000 <= Date.now()) return null;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: config.callback.href,
      grant_type: "authorization_code", code, code_verifier: state.verifier,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) return null;
  const { id_token } = z.object({ id_token: z.string() }).parse(await response.json());
  const { payload } = await jwtVerify(id_token, jwks, {
    issuer: ["https://accounts.google.com", "accounts.google.com"], audience: config.clientId,
    algorithms: ["RS256"], requiredClaims: ["exp", "sub", "iat"],
  });
  if (payload.nonce !== state.nonce) return null;
  const email = authoritativeGoogleEmail({ email: payload.email, email_verified: payload.email_verified, hd: payload.hd });
  if (!email) return null;
  const user = await db.user.findUnique({ where: { email }, select: { id: true, deletedAt: true, passwordHash: true } });
  if (!user?.passwordHash || user.deletedAt) return null;
  return issuePasswordReset(env().SESSION_SECRET, { id: user.id, passwordHash: user.passwordHash }, Math.floor(Date.now() / 1000));
}
