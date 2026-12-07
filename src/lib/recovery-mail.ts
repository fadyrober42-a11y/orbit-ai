import { createHmac } from "node:crypto";
import { db } from "./db";
import { env } from "./env";
import { issuePasswordReset } from "./credentials";

export function recoveryMail() {
  const config = env();
  const key = config.RESEND_API_KEY;
  const from = config.RECOVERY_FROM_EMAIL;
  if (!key || !from) return null;
  try {
    const app = new URL(config.APP_URL);
    if (app.protocol !== "https:" || app.username || app.password) return null;
    return { key, from, app, secret: config.SESSION_SECRET };
  } catch {
    return null;
  }
}

export async function sendRecoveryEmail(config: NonNullable<ReturnType<typeof recoveryMail>>, email: string) {
  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, email: true, deletedAt: true, passwordHash: true },
  });
  if (!user?.passwordHash || user.deletedAt) return;

  // Repeated requests in the same ten-minute window produce the same email and key.
  const windowStart = Math.floor(Date.now() / 600_000) * 600;
  const resetLink = new URL("/reset-password", config.app);
  resetLink.hash = await issuePasswordReset(config.secret, { id: user.id, passwordHash: user.passwordHash }, windowStart);
  const recipientKey = createHmac("sha256", config.secret).update(user.id).digest("hex");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.key}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `orbit-recovery/${recipientKey}/${windowStart}`,
    },
    body: JSON.stringify({
      from: config.from,
      to: [user.email],
      subject: "Reset your Orbit AI password",
      text: `To reset your Orbit AI password, open this link:\n\n${resetLink}\n\nThe link is valid for up to 30 minutes. If you didn’t request it, you can ignore this email.`,
    }),
    signal: AbortSignal.timeout(6_000),
  });
  if (!response.ok) throw new Error(`Recovery email provider returned ${response.status}`);
}
