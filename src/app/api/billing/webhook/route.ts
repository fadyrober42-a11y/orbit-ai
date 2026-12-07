import { z } from "zod";
import { billingConfig, billingProof, billingSource, safeSignature, validBillingSignature } from "@/lib/billing";
import { db } from "@/lib/db";

const Event = z.object({
  event_id: z.string().min(1), event_type: z.string(), occurred_at: z.string().datetime({ offset: true }),
  data: z.object({
    id: z.string().regex(/^sub_[a-z0-9]+$/), customer_id: z.string().regex(/^ctm_[a-z0-9]+$/),
    status: z.string(), custom_data: z.object({ orbit_workspace: z.string(), orbit_proof: z.string() }).nullable().optional(),
    items: z.array(z.object({ price: z.object({ id: z.string() }) })),
    current_billing_period: z.object({ ends_at: z.string().datetime({ offset: true }) }).nullable(),
  }),
});

export async function POST(request: Request) {
  const config = billingConfig();
  if (!config) return new Response(null, { status: 503 });
  const raw = await request.text();
  if (raw.length > 200_000 || !validBillingSignature(raw, request.headers.get("paddle-signature") ?? "", config.webhookSecret)) return new Response(null, { status: 401 });
  let input: unknown;
  try { input = JSON.parse(raw); } catch { return new Response(null, { status: 400 }); }
  if (!z.object({ event_type: z.string().startsWith("subscription.") }).safeParse(input).success) return new Response(null, { status: 204 });
  const event = Event.safeParse(input);
  if (!event.success) return new Response(null, { status: 400 });
  const data = event.data.data;
  const workspace = data.custom_data?.orbit_workspace;
  if (!workspace || !safeSignature(data.custom_data?.orbit_proof ?? "", billingProof(workspace, config.webhookSecret))) return new Response(null, { status: 204 });
  const exists = await db.workspace.findUnique({ where: { id: workspace }, select: { id: true } });
  if (!exists) return new Response(null, { status: 204 });
  const entitled = !config.sandbox && data.status === "active" && data.items.some((item) => item.price.id === config.priceId);
  await db.webhookEvent.createMany({
    data: {
      workspaceId: workspace, source: billingSource, deliveryId: event.data.event_id, verified: true,
      payload: { subscriptionId: data.id, customerId: data.customer_id, happenedAt: event.data.occurred_at,
        periodEnd: data.current_billing_period?.ends_at ?? null, entitled },
    },
    skipDuplicates: true,
  });
  return new Response(null, { status: 204 });
}
