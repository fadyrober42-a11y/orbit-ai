import { z } from "zod";
import { encryptSecret } from "@/core/crypto";
import { db } from "@/lib/db";
import { requireMailAdmin } from "@/lib/google-oauth";
import { body, handle, HttpError, json, rateLimit, requireSession } from "@/lib/http";
import { metaRequest } from "@/lib/meta";

const Input = z.object({
  provider: z.enum(["whatsapp", "instagram"]), externalId: z.string().regex(/^\d{5,30}$/),
  token: z.string().trim().min(20).max(4096).regex(/^[A-Za-z0-9._|~-]+$/),
});
export const POST = handle(async (request) => {
  const session = await requireSession();
  await requireMailAdmin(session);
  rateLimit(`meta-connect:${session.userId}`, 6, 60_000);
  const { provider, externalId, token } = await body(request, Input);
  const fields = provider === "whatsapp" ? "id,display_phone_number" : "id,username";
  const result = z.object({ id: z.string() }).parse(await metaRequest(provider, `${externalId}?fields=${fields}`, token));
  if (result.id !== externalId) throw new HttpError(422, "The access token did not confirm that account ID.");
  const credential = { accessTokenEnc: encryptSecret(token) };
  await db.connectedAccount.upsert({
    where: { workspaceId_provider_externalId: { workspaceId: session.workspaceId, provider, externalId } },
    create: { workspaceId: session.workspaceId, provider, externalId, status: "CONNECTED", credential: { create: credential } },
    update: { status: "CONNECTED", credential: { upsert: { create: credential, update: credential } } },
  });
  return json({ ok: true });
});
