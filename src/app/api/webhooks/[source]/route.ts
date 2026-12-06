import { verifyWebhookSignature } from "@/core/crypto";
import { db } from "@/lib/db";
import { HttpError, json } from "@/lib/http";

/**
 * Inbound webhook receiver. Requires `x-orbit-workspace`, `x-orbit-delivery` and an HMAC-SHA256
 * `x-orbit-signature` over the raw body using the workspace's webhook secret (WEBHOOK_SECRET_<workspaceId>
 * is a placeholder: per-workspace secret storage is listed as planned in docs/STATUS.md). Unsigned or
 * mis-signed requests are rejected before anything is stored. Duplicate deliveries are ignored.
 */
export async function POST(req: Request, { params }: { params: Promise<{ source: string }> }) {
  try {
    const { source } = await params;
    const raw = await req.text();
    const workspaceId = req.headers.get("x-orbit-workspace");
    const deliveryId = req.headers.get("x-orbit-delivery");
    if (!workspaceId || !deliveryId) throw new HttpError(400, "Missing x-orbit-workspace or x-orbit-delivery header");

    const secret = process.env[`WEBHOOK_SECRET_${workspaceId}`];
    if (!secret || !verifyWebhookSignature(raw, req.headers.get("x-orbit-signature"), secret)) {
      throw new HttpError(401, "Invalid signature");
    }
    let payload: unknown;
    try { payload = JSON.parse(raw); } catch { throw new HttpError(400, "Body must be JSON"); }

    try {
      await db.webhookEvent.create({ data: { workspaceId, source, deliveryId, verified: true, payload: payload as object } });
    } catch (e: any) {
      if (e?.code === "P2002") return json({ ok: true, duplicate: true });
      throw e;
    }
    return json({ ok: true });
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error("webhook error", e instanceof Error ? e.message : e);
    return json({ error: "Webhook processing failed" }, 500);
  }
}
