import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readVerification } from "@/lib/email-verification";
import { env } from "@/lib/env";
import { handle } from "@/lib/http";

export const GET = handle(async (request) => {
  const token = new URL(request.url).searchParams.get("token");
  const details = token && token.length < 2048 ? await readVerification(token, env().SESSION_SECRET) : null;
  let verified = false;
  if (details) {
    const user = await db.user.findFirst({
      where: { id: details.userId, email: details.email, deletedAt: null, memberships: { some: { workspaceId: details.workspaceId } } },
      select: { id: true },
    });
    if (user) {
      const identity = { source: "orbit-email-verification", deliveryId: user.id };
      await db.webhookEvent.upsert({
        where: { source_deliveryId: identity },
        create: { ...identity, workspaceId: details.workspaceId, verified: true, payload: details.email },
        update: { workspaceId: details.workspaceId, verified: true, payload: details.email },
      });
      verified = true;
    }
  }
  const response = NextResponse.redirect(new URL(`/data?email=${verified ? "verified" : "invalid"}`, env().APP_URL), 303);
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
});
