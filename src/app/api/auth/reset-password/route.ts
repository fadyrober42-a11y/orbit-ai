import { cookies } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { matchesResetCredential, readPasswordReset } from "@/lib/credentials";
import { body, handle, HttpError, json, rateLimit } from "@/lib/http";
import { recoveryGrantCookie, recoveryGrantOptions } from "@/lib/google-recovery";
import { passwordSchema } from "@/lib/password-policy";
import { destroySession, hashPassword } from "@/lib/session";

const Input = z.object({ token: z.string().min(1).max(2048).optional(), password: passwordSchema });
const invalid = () => new HttpError(400, "This reset link is invalid or expired. Request a new one.");

export const POST = handle(async (req) => {
  rateLimit(`reset:${req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local"}`, 12, 60_000);
  const { token, password } = await body(req, Input);
  const secret = env().SESSION_SECRET;
  const jar = await cookies();
  const grant = token ?? jar.get(recoveryGrantCookie)?.value;
  const reset = grant ? await readPasswordReset(secret, grant) : null;
  if (!reset) throw invalid();

  const user = await db.user.findUnique({
    where: { id: reset.userId },
    select: { passwordHash: true, deletedAt: true },
  });
  if (!user?.passwordHash || user.deletedAt || !matchesResetCredential(secret, reset.credential, user.passwordHash)) throw invalid();

  const newHash = await hashPassword(password);
  // Comparing the previous hash makes the reset single-use, even when requests overlap.
  const updated = await db.user.updateMany({
    where: { id: reset.userId, passwordHash: user.passwordHash, deletedAt: null },
    data: { passwordHash: newHash },
  });
  if (updated.count !== 1) throw invalid();
  jar.set(recoveryGrantCookie, "", recoveryGrantOptions(0));
  await destroySession();
  return json({ ok: true });
});
