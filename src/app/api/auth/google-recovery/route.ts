import { NextResponse } from "next/server";
import { googleOAuthConfig, googleStateLifetime } from "@/lib/google-oauth";
import { recoveryCookieOptions, recoveryStateCookie, startGoogleRecovery } from "@/lib/google-recovery";
import { handle, HttpError, rateLimit } from "@/lib/http";

export const POST = handle(async (request) => {
  rateLimit(`google-recovery:${request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local"}`, 12, 60_000);
  const config = googleOAuthConfig();
  if (!config) throw new HttpError(503, "Google recovery is unavailable on this deployment.");
  if (request.headers.get("origin") !== config.callback.origin) {
    throw new HttpError(403, "Open Orbit at its main address to use Google recovery.");
  }
  const { url, cookie } = startGoogleRecovery(config);
  const response = NextResponse.json({ url: url.href }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(recoveryStateCookie, cookie, recoveryCookieOptions(config.callback.pathname, googleStateLifetime, config.callback.protocol === "https:"));
  return response;
});
