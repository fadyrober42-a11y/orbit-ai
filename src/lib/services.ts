import { GatewayAIProvider, gatewayToken } from "@/ai/gateway";
import { AnthropicProvider } from "@/ai/anthropic";
import { MockAIProvider } from "@/ai/mock";
import type { AIProvider } from "@/ai/provider";
import { GmailConnector } from "@/connectors/gmail";
import { createRegistry, type ConnectorRegistry } from "@/connectors/registry";
import { decryptSecret, encryptSecret } from "@/core/crypto";
import { env } from "./env";
import { db } from "./db";

let registry: ConnectorRegistry | undefined;

/** Refreshes expired access tokens using the stored (encrypted) refresh token. */
export const tokenProvider = {
  async getAccessToken(accountId: string): Promise<string> {
    const cred = await db.oAuthCredential.findUnique({ where: { accountId }, include: { account: true } });
    if (!cred) throw new Error("This account is not connected. Reconnect it on the Integrations page.");
    const stillValid = cred.expiresAt && cred.expiresAt.getTime() - Date.now() > 60_000;
    if (stillValid) return decryptSecret(cred.accessTokenEnc);
    if (!cred.refreshTokenEnc) throw new Error("Access token expired and no refresh token is stored. Reconnect the account.");

    const e = env();
    const isGoogle = cred.account.provider === "gmail" || cred.account.provider === "google_calendar";
    const res = await fetch(isGoogle ? "https://oauth2.googleapis.com/token" : "https://login.microsoftonline.com/common/oauth2/v2.0/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: (isGoogle ? e.GOOGLE_CLIENT_ID : e.MICROSOFT_CLIENT_ID) ?? "",
        client_secret: (isGoogle ? e.GOOGLE_CLIENT_SECRET : e.MICROSOFT_CLIENT_SECRET) ?? "",
        refresh_token: decryptSecret(cred.refreshTokenEnc),
        grant_type: "refresh_token",
      }),
    });
    if (!res.ok) {
      await db.connectedAccount.update({ where: { id: accountId }, data: { status: "EXPIRED" } });
      throw new Error(`Token refresh failed (${res.status}). Reconnect the account.`);
    }
    const t = (await res.json()) as { access_token: string; expires_in: number; refresh_token?: string };
    await db.oAuthCredential.update({
      where: { accountId },
      data: {
        accessTokenEnc: encryptSecret(t.access_token),
        expiresAt: new Date(Date.now() + t.expires_in * 1000),
        ...(t.refresh_token ? { refreshTokenEnc: encryptSecret(t.refresh_token) } : {}),
      },
    });
    return t.access_token;
  },
};

export function getRegistry(): ConnectorRegistry {
  registry ??= createRegistry(env().CONNECTOR_MODE, tokenProvider);
  return registry;
}

export function getLiveGmailConnector() {
  return new GmailConnector(tokenProvider);
}

export function getAI(timezone: string, userId?: string): AIProvider {
  const e = env();
  if (e.AI_PROVIDER === "anthropic" && e.ANTHROPIC_API_KEY) {
    return new AnthropicProvider(e.ANTHROPIC_API_KEY, e.AI_MODEL);
  }
  const token = gatewayToken();
  if (token && userId) return new GatewayAIProvider(token, `account:${userId}`);
  return new MockAIProvider(timezone);
}
