import { SignJWT, jwtVerify } from "jose";
import { recoveryMail } from "./recovery-mail";

const audience = "orbit:verify-email";

export async function sendVerification(account: { id: string; email: string }, workspaceId: string) {
  const config = recoveryMail();
  if (!config) throw new Error("Email delivery is unavailable.");
  const window = Math.floor(Date.now() / 600_000) * 600;
  const token = await new SignJWT({ workspaceId, email: account.email })
    .setProtectedHeader({ alg: "HS256" }).setSubject(account.id).setAudience(audience)
    .setIssuedAt(window).setExpirationTime(window + 1800).sign(new TextEncoder().encode(config.secret));
  const link = new URL("/api/auth/verify-email", config.app);
  link.searchParams.set("token", token);
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json", "Idempotency-Key": `orbit-verify/${account.id}/${window}` },
    body: JSON.stringify({ from: config.from, to: [account.email], subject: "Verify your Orbit email", text: `Verify your Orbit email address: ${link}\n\nThis link expires within 30 minutes.` }),
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw new Error("The email provider could not accept the message.");
}

export async function readVerification(token: string, secret: string) {
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ["HS256"], audience });
    if (!payload.sub || typeof payload.workspaceId !== "string" || typeof payload.email !== "string") return null;
    return { userId: payload.sub, workspaceId: payload.workspaceId, email: payload.email };
  } catch { return null; }
}
