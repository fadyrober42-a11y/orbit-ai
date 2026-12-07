import { after } from "next/server";
import { z } from "zod";
import { body, handle, HttpError, json, rateLimit } from "@/lib/http";
import { recoveryMail, sendRecoveryEmail } from "@/lib/recovery-mail";

const Input = z.object({ email: z.string().trim().email().max(254) });

export const POST = handle(async (req) => {
  const { email } = await body(req, Input);
  const config = recoveryMail();
  if (!config) throw new HttpError(503, "Password reset emails are currently unavailable.");
  rateLimit(`recovery:${req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local"}`, 12, 60_000);

  after(async () => {
    try {
      await sendRecoveryEmail(config, email.toLowerCase());
    } catch {
      console.error("Orbit could not deliver a password recovery email.");
    }
  });
  return json({ ok: true });
});
