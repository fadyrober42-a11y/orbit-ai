import { NextResponse } from "next/server";
import { z } from "zod";
import { createGoogleAuthorization, googleOAuthConfig, googleStateCookie, googleStateLifetime, requireMailAdmin } from "@/lib/google-oauth";
import { handle, HttpError, rateLimit, requireSession } from "@/lib/http";

export const POST = handle(async (request) => {
  const session = await requireSession();
  await requireMailAdmin(session);
  rateLimit(`gmail-connect:${session.userId}`, 8, 60_000);
  const config = googleOAuthConfig();
  if (!config) throw new HttpError(503, "Google sign-in is not configured.");
  if (request.headers.get("origin") !== config.callback.origin) {
    throw new HttpError(403, "Open Orbit at its configured app address to connect Google.");
  }
  const requestBody = await request.text();
  let data: unknown;
  try {
    data = requestBody ? JSON.parse(requestBody) : {};
  } catch {
    throw new HttpError(400, "Body must be valid JSON.");
  }
  const { integration } = z.object({
    integration: z.enum(["gmail", "google_calendar"]).default("gmail"),
  }).parse(data);
  const { url, cookie } = createGoogleAuthorization(config, session, integration);
  const response = NextResponse.json({ url: url.href }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(googleStateCookie, cookie, {
    httpOnly: true, secure: config.callback.protocol === "https:", sameSite: "lax",
    path: config.callback.pathname, maxAge: googleStateLifetime,
  });
  return response;
});
