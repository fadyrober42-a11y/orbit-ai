import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { db } from "./db";

export function billingConfig() {
  const key = process.env.PADDLE_API_KEY;
  const clientToken = process.env.PADDLE_CLIENT_TOKEN;
  const priceId = process.env.PADDLE_PRICE_ID;
  const webhookSecret = process.env.PADDLE_WEBHOOK_SECRET;
  const sandbox = process.env.PADDLE_ENVIRONMENT === "sandbox";
  if (!key || !clientToken?.startsWith(sandbox ? "test_" : "live_") || !priceId?.startsWith("pri_") || !webhookSecret) return null;
  return { key, clientToken, priceId, webhookSecret, sandbox };
}

export async function paddleRequest(config: NonNullable<ReturnType<typeof billingConfig>>, path: string, data?: unknown) {
  const response = await fetch(`https://${config.sandbox ? "sandbox-api" : "api"}.paddle.com${path}`, {
    method: data ? "POST" : "GET",
    headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw new Error(`Paddle returned HTTP ${response.status}.`);
  return response.json();
}

export function billingProof(workspaceId: string, secret: string) {
  return createHmac("sha256", secret).update(`orbit:billing:${workspaceId}`).digest("hex");
}

export function safeSignature(signature: string, expected: string) {
  if (!/^[a-f0-9]{64}$/.test(signature)) return false;
  return timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(expected, "hex"));
}

export function validBillingSignature(raw: string, header: string, secret: string, now = Date.now()) {
  const fields = header.split(";").map((part) => part.trim());
  const timestamp = fields.find((part) => /^ts=\d+$/.test(part))?.slice(3);
  if (!timestamp || Math.abs(now - Number(timestamp) * 1000) > 5000) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}:${raw}`).digest("hex");
  return fields.some((part) => part.startsWith("h1=") && safeSignature(part.slice(3), expected));
}

export const billingSource = "paddle-orbit-subscription";
export const BillingSnapshot = z.object({
  subscriptionId: z.string().regex(/^sub_[a-z0-9]+$/),
  customerId: z.string().regex(/^ctm_[a-z0-9]+$/),
  happenedAt: z.string().datetime({ offset: true }),
  periodEnd: z.string().datetime({ offset: true }).nullable(),
  entitled: z.boolean(),
});

export async function getBilling(workspaceId: string) {
  const events = await db.webhookEvent.findMany({
    where: { workspaceId, source: billingSource, verified: true }, select: { payload: true },
  });
  const latest = new Map<string, z.infer<typeof BillingSnapshot>>();
  for (const event of events) {
    const value = BillingSnapshot.safeParse(event.payload);
    if (!value.success) continue;
    const data = value.data;
    const previous = latest.get(data.subscriptionId);
    const happenedAt = Date.parse(data.happenedAt);
    if (!previous || happenedAt > Date.parse(previous.happenedAt) ||
        (happenedAt === Date.parse(previous.happenedAt) && !data.entitled)) latest.set(data.subscriptionId, data);
  }
  const record = [...latest.values()].sort((a, b) => Date.parse(b.happenedAt) - Date.parse(a.happenedAt));
  const active = record.find((item) => item.entitled && item.periodEnd && Date.parse(item.periodEnd) > Date.now());
  return { active: Boolean(active), customerId: (active ?? record[0])?.customerId };
}
