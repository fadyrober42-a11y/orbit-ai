import { z } from "zod";
import { db } from "@/lib/db";
import { body, handle, HttpError, json, rateLimit } from "@/lib/http";
import { passwordSchema } from "@/lib/password-policy";
import { createSession, hashPassword } from "@/lib/session";

const Input = z.object({
  email: z.string().email().max(254),
  password: passwordSchema,
  name: z.string().min(1).max(100),
  timezone: z.string().default("UTC"),
});

export const POST = handle(async (req) => {
  rateLimit(`register:${req.headers.get("x-forwarded-for") ?? "local"}`, 10, 60_000);
  const { email, password, name, timezone } = await body(req, Input);
  const exists = await db.user.findUnique({ where: { email: email.toLowerCase() } });
  if (exists) throw new HttpError(409, "An account with this email already exists");

  const user = await db.user.create({
    data: {
      email: email.toLowerCase(), name, passwordHash: await hashPassword(password),
      preferences: { create: {} },
      memberships: { create: { role: "OWNER", workspace: { create: { name: `${name}'s workspace`, timezone } } } },
    },
    include: { memberships: true },
  });
  await createSession({ userId: user.id, workspaceId: user.memberships[0]!.workspaceId }, user.passwordHash);
  return json({ ok: true }, 201);
});
