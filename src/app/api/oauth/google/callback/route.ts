import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { decryptSecret } from "@/core/crypto";
import { googleOAuthConfig, googleStateCookie, type GoogleIntegration, requireMailAdmin, storeGoogleAccount } from "@/lib/google-oauth";
import { handle, HttpError, requireSession } from "@/lib/http";

const State = z.object({
  state: z.string(), verifier: z.string(), expiresAt: z.number(),
  userId: z.string(), workspaceId: z.string(), integration: z.enum(["gmail", "google_calendar"]).default("gmail"),
});

export const GET = handle(async (request) => {
  const config = googleOAuthConfig();
  if (!config) throw new HttpError(503, "Gmail sign-in is not configured.");
  const session = await requireSession();
  await requireMailAdmin(session);
  const params = new URL(request.url).searchParams;
  const cookie = (await cookies()).get(googleStateCookie)?.value;
  let result = "failed";
  let integration: GoogleIntegration = "gmail";

  try {
    if (!cookie) throw new Error();
    const state = State.parse(JSON.parse(decryptSecret(cookie)));
    if (state.state !== params.get("state") || state.expiresAt < Date.now() ||
        state.userId !== session.userId || state.workspaceId !== session.workspaceId) {
      throw new Error();
    }

    integration = state.integration;
    const code = params.get("code");
    if (!code || params.has("error")) throw new Error();
    await storeGoogleAccount(config, session.workspaceId, code, state.verifier, integration);
    result = "connected";
  } catch {
    // Redirect with a fixed status instead of exposing Google responses or cookies.
  }

  const response = NextResponse.redirect(new URL(`/integrations?${integration}=${result}`, config.callback), 303);
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(googleStateCookie, "", {
    httpOnly: true, secure: config.callback.protocol === "https:", sameSite: "lax",
    path: config.callback.pathname, maxAge: 0,
  });
  return response;
});
