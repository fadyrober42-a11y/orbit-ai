import { accountTrial } from "@/core/trial";
import { z } from "zod";
import { billingConfig, billingProof, getBilling, paddleRequest } from "@/lib/billing";
import { db } from "@/lib/db";
import { handle, HttpError, json, rateLimit, requireSession } from "@/lib/http";

export const POST = handle(async () => {
  const session = await requireSession();
  const config = billingConfig();
  if (!config) throw new HttpError(503, "Checkout is unavailable until Orbit’s payment account is connected.");
  const owner = await db.workspaceMember.findFirst({ where: { userId: session.userId, workspaceId: session.workspaceId, role: "OWNER" }, select: { id: true } });
  if (!owner) throw new HttpError(403, "Only the workspace owner can subscribe.");
  const user = await db.user.findUniqueOrThrow({ where: { id: session.userId }, select: { createdAt: true } });
  if (accountTrial(user.createdAt).active) throw new HttpError(409, "Your free trial is active. Checkout opens when it ends.");
  rateLimit(`billing-checkout:${session.workspaceId}`, 4, 60_000);
  if ((await getBilling(session.workspaceId)).active) throw new HttpError(409, "Orbit Pro is already active. Open the billing portal to manage your plan.");
  try {
    const price = z.object({ data: z.object({
      unit_price: z.object({ amount: z.literal("1000"), currency_code: z.literal("USD") }),
      billing_cycle: z.object({ interval: z.literal("month"), frequency: z.literal(1) }),
      trial_period: z.null(),
    }) }).safeParse(await paddleRequest(config, `/prices/${config.priceId}`));
    if (!price.success) throw new Error("The configured price does not match the $10 monthly plan.");
    const result = await paddleRequest(config, "/transactions", {
      items: [{ price_id: config.priceId, quantity: 1 }],
      custom_data: { orbit_workspace: session.workspaceId, orbit_proof: billingProof(session.workspaceId, config.webhookSecret) },
    });
    const id = z.object({ data: z.object({ id: z.string().regex(/^txn_[a-z0-9]+$/) }) }).parse(result).data.id;
    return json({ id, clientToken: config.clientToken, sandbox: config.sandbox });
  } catch { throw new HttpError(502, "Paddle could not open checkout. Try again later."); }
});
