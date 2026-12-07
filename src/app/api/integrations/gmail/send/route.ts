import { requireTrial } from "@/lib/trial-access";
import { z } from "zod";
import { GmailRequestError } from "@/connectors/gmail";
import { db } from "@/lib/db";
import { gmailSendScope, googleOAuthConfig, requireMailAdmin } from "@/lib/google-oauth";
import { body, handle, HttpError, json, rateLimit, requireSession } from "@/lib/http";
import { getLiveGmailConnector } from "@/lib/services";

const Message = z.object({
  accountId: z.string().min(1),
  to: z.string().trim().email(),
  subject: z.string().trim().min(1).max(200),
  message: z.string().trim().min(1).max(10_000),
});

export const POST = handle(async (request) => {
  const config = googleOAuthConfig();
  if (!config) throw new HttpError(503, "Live Gmail is not configured.");
  if (request.headers.get("origin") !== config.callback.origin) throw new HttpError(403, "Use Orbit's configured app address.");
  const session = await requireSession();
  await requireTrial(session.userId, session.workspaceId);
  await requireMailAdmin(session);
  rateLimit(`gmail-send:${session.workspaceId}`, 10, 60_000);
  const { accountId, to, subject, message } = await body(request, Message);
  const account = await db.connectedAccount.findFirst({
    where: { id: accountId, workspaceId: session.workspaceId, provider: "gmail", status: "CONNECTED", scopes: { has: gmailSendScope } },
    select: { id: true, externalId: true, workspace: { select: { emergencyStop: true } } },
  });
  if (!account?.externalId) throw new HttpError(409, "Connect or reconnect your Gmail account first.");
  if (account.workspace.emergencyStop) throw new HttpError(409, "Turn off Emergency Stop before sending.");

  try {
    await getLiveGmailConnector().sendEmail(account.id, { from: account.externalId, to: [to], subject, body: message });
  } catch (error) {
    const message = error instanceof GmailRequestError
      ? error.message
      : "Gmail did not confirm the send. Check your Sent folder before trying again.";
    throw new HttpError(502, message);
  }
  return json({ sent: true });
});
