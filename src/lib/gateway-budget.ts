import { createHmac } from "node:crypto";
import { db } from "./db";
import { env } from "./env";

const workspaceId = "orbit-system-ai-usage";
const action = "ai.gateway.request";

export class GatewayQuotaError extends Error {}

export async function reserveGatewayRequest(actor: string, guest: boolean, now = new Date()) {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const opaqueId = createHmac("sha256", env().SESSION_SECRET).update(actor).digest("hex");

  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(864742341)) AS quota_lock`;
    const monthCount = await tx.auditLog.count({ where: { workspaceId, action, createdAt: { gte: month } } });
    if (monthCount >= 1000) throw new GatewayQuotaError("Orbit’s AI usage limit has been reached for this month.");
    const dailyCount = await tx.auditLog.count({ where: { workspaceId, action, actorId: opaqueId, createdAt: { gte: day } } });
    if (dailyCount >= (guest ? 4 : 25)) throw new GatewayQuotaError("You’ve reached today’s AI chat limit. Try again tomorrow.");
    await tx.workspace.upsert({
      where: { id: workspaceId }, update: {},
      create: { id: workspaceId, name: "Orbit internal AI usage", timezone: "UTC" },
    });
    await tx.auditLog.create({ data: { workspaceId, action, actorId: opaqueId } });
  });
}
