import { z } from "zod";
import { billingConfig, getBilling, paddleRequest } from "@/lib/billing";
import { db } from "@/lib/db";
import { handle, HttpError, json, rateLimit, requireSession } from "@/lib/http";

export const POST = handle(async () => {
  const session = await requireSession();
  const config = billingConfig();
  if (!config) throw new HttpError(503, "Billing is unavailable.");
  const owner = await db.workspaceMember.findFirst({ where: { userId: session.userId, workspaceId: session.workspaceId, role: "OWNER" } });
  if (!owner) throw new HttpError(403, "Only the workspace owner can manage billing.");
  rateLimit(`billing-portal:${session.workspaceId}`, 6, 60_000);
  const { customerId } = await getBilling(session.workspaceId);
  if (!customerId) throw new HttpError(404, "No billing account is linked to this workspace yet.");
  try {
    const result = await paddleRequest(config, `/customers/${customerId}/portal-sessions`, {});
    const url = new URL(z.object({ data: z.object({ urls: z.object({ general: z.object({ overview: z.string().url() }) }) }) }).parse(result).data.urls.general.overview);
    if (url.protocol !== "https:" || !["buyer-portal.paddle.com", "sandbox-buyer-portal.paddle.com"].includes(url.hostname)) throw new Error();
    return json({ url: url.href });
  } catch { throw new HttpError(502, "Paddle could not open your billing portal."); }
});
