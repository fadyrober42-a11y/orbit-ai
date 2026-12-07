import { accountTrial } from "@/core/trial";
import { getBilling } from "./billing";
import { db } from "./db";
import { HttpError } from "./http";

export async function requireTrial(userId: string, workspaceId?: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { createdAt: true } });
  if (!accountTrial(user.createdAt).active && !(workspaceId && (await getBilling(workspaceId)).active)) throw new HttpError(402, "Your 30-day trial has ended. See Plans & pricing for availability.");
}
