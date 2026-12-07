import { z } from "zod";
import { db } from "@/lib/db";
import { body, handle, HttpError, json, rateLimit } from "@/lib/http";
import { createSession, verifyPassword } from "@/lib/session";

const Input = z.object({ email: z.string().email(), password: z.string().min(1) });

export const POST = handle(async (req) => {
  const { email, password } = await body(req, Input);
  rateLimit(`login:${email.toLowerCase()}`, 8, 60_000);
  const user = await db.user.findUnique({ where: { email: email.toLowerCase() }, include: { memberships: true } });
  // Same message for unknown user and wrong password: do not reveal which emails are registered.
  if (!user?.passwordHash || user.deletedAt || !(await verifyPassword(password, user.passwordHash)) || !user.memberships[0]) {
    throw new HttpError(401, "Incorrect email or password");
  }
  await createSession({ userId: user.id, workspaceId: user.memberships[0].workspaceId }, user.passwordHash);
  return json({ ok: true });
});
