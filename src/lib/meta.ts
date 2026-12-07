import { z } from "zod";
import type { SocialAction } from "@/core/social-actions";
import { decryptSecret } from "@/core/crypto";
import { db } from "./db";
import { HttpError } from "./http";

export type MetaPlatform = "whatsapp" | "instagram";
const providerId = z.string().regex(/^\d{5,30}$/);
const Published = z.object({ id: z.string().min(1) });

export async function metaRequest(provider: MetaPlatform, path: string, token: string, body?: unknown) {
  const host = provider === "whatsapp" ? "graph.facebook.com" : "graph.instagram.com";
  const version = process.env.META_GRAPH_VERSION || "v27.0";
  if (!/^v\d+\.\d+$/.test(version)) throw new Error("Invalid Meta Graph API version.");
  const response = await fetch(`https://${host}/${version}/${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(9_000),
  });
  if (!response.ok) throw new HttpError(422, `Meta returned HTTP ${response.status}. Check the account permissions, template or media before retrying.`);
  return response.json();
}

export async function requireMetaAccount(workspaceId: string, action: SocialAction) {
  const account = await db.connectedAccount.findFirst({
    where: { id: action.accountId, workspaceId, provider: action.connector, status: "CONNECTED" },
    include: { credential: true },
  });
  if (!account?.credential || !account.externalId) throw new HttpError(409, "Connect the selected Meta account in Integrations.");
  return { id: providerId.parse(account.externalId), token: decryptSecret(account.credential.accessTokenEnc) };
}

export async function executeMetaAction(workspaceId: string, action: SocialAction) {
  const { id, token } = await requireMetaAccount(workspaceId, action);
  if (action.type === "send_whatsapp") {
    const result = await metaRequest("whatsapp", `${id}/messages`, token, {
      messaging_product: "whatsapp", to: action.to.slice(1), type: "template",
      template: { name: action.template, language: { code: action.language } },
    });
    return z.object({ messages: z.array(Published).nonempty() }).parse(result).messages[0].id;
  }
  const container = Published.parse(await metaRequest("instagram", `${id}/media`, token, {
    image_url: action.imageUrl,
    ...(action.format === "story" ? { media_type: "STORIES" } : { caption: action.caption }),
  }));
  for (let i = 0; i < 4; i++) {
    const { status_code } = z.object({ status_code: z.string() }).parse(await metaRequest("instagram", `${encodeURIComponent(container.id)}?fields=status_code`, token));
    if (status_code === "FINISHED") {
      return Published.parse(await metaRequest("instagram", `${id}/media_publish`, token, { creation_id: container.id })).id;
    }
    if (status_code !== "IN_PROGRESS") throw new Error(`Instagram couldn’t process the image (${status_code}).`);
    if (i < 3) await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  throw new Error("Instagram is still processing the image. Review the URL and schedule another run.");
}
