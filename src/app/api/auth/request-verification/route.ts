import { db } from "@/lib/db";
import { sendVerification } from "@/lib/email-verification";
import { handle, HttpError, json, rateLimit, requireSession } from "@/lib/http";
import { recoveryMail } from "@/lib/recovery-mail";

export const POST = handle(async () => {
  const session = await requireSession();
  rateLimit(`verify-email:${session.userId}`, 3, 600_000);
  if (!recoveryMail()) throw new HttpError(503, "Verification email is unavailable until Orbit’s sender is connected.");
  const account = await db.user.findUniqueOrThrow({ where: { id: session.userId }, select: { id: true, email: true } });
  await sendVerification(account, session.workspaceId).catch(() => { throw new HttpError(502, "Couldn’t send the verification email. Try again later."); });
  return json({ ok: true });
});
