import { ConnectorError, type ConnectorInfo, type MailConnector, type ReplyCheckInput, type SendEmailInput, type TokenProvider } from "./types";

const API = "https://graph.microsoft.com/v1.0/me";

export const outlookInfo: ConnectorInfo = {
  id: "outlook",
  name: "Microsoft Outlook",
  category: "Communication",
  status: "needs_configuration",
  actions: ["send_email", "send_follow_up", "check_email_reply"],
  triggers: ["new_email (planned)"],
  scopes: ["Mail.Send", "Mail.Read", "offline_access"],
  requires: ["MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET", "Azure app registration with Mail.Send / Mail.Read"],
};

export class OutlookConnector implements MailConnector {
  readonly info = outlookInfo;
  readonly mode = "live" as const;
  constructor(private readonly tokens: TokenProvider, private readonly fetchImpl: typeof fetch = fetch) {}

  private async call(accountId: string, path: string, init?: RequestInit, expectJson = true) {
    const token = await this.tokens.getAccessToken(accountId);
    const res = await this.fetchImpl(`${API}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
    if (!res.ok) throw new ConnectorError(`Microsoft Graph ${res.status}`, String(res.status), res.status === 429 || res.status >= 500);
    return expectJson ? ((await res.json()) as any) : null;
  }

  /**
   * Graph's /sendMail returns 202 with no ids, so we create a draft first (which returns the
   * message id and conversationId we need for reply tracking), then send that draft.
   */
  async sendEmail(accountId: string, input: SendEmailInput) {
    const draft = await this.call(accountId, "/messages", {
      method: "POST",
      body: JSON.stringify({
        subject: input.subject,
        body: { contentType: "Text", content: input.body },
        toRecipients: input.to.map((address) => ({ emailAddress: { address } })),
      }),
    });
    if (!draft?.id || !draft?.conversationId) throw new ConnectorError("Graph did not return a draft id", "unconfirmed", true);
    await this.call(accountId, `/messages/${encodeURIComponent(draft.id)}/send`, { method: "POST" }, false);
    return {
      providerMessageId: draft.id as string,
      threadId: draft.conversationId as string,
      rfcMessageId: draft.internetMessageId as string | undefined,
      providerStatus: "202",
    };
  }

  async checkReply(accountId: string, input: ReplyCheckInput) {
    // conversationId is an opaque id, but escape single quotes for the OData literal.
    const conv = input.threadId.replace(/'/g, "''");
    const since = input.since.toISOString();
    const filter = `conversationId eq '${conv}' and receivedDateTime gt ${since}`;
    const data = await this.call(accountId, `/messages?$filter=${encodeURIComponent(filter)}&$select=id,from,isDraft&$top=25`);
    for (const m of (data.value ?? []) as any[]) {
      const from: string = m.from?.emailAddress?.address ?? "";
      if (!m.isDraft && from && from.toLowerCase() !== input.selfAddress.toLowerCase()) return { replied: true, replyMessageId: m.id as string };
    }
    return { replied: false };
  }

  async testConnection(accountId: string) {
    try {
      const p = await this.call(accountId, "");
      return { ok: true, detail: `Connected as ${p.mail ?? p.userPrincipalName}` };
    } catch (e) {
      return { ok: false, detail: e instanceof Error ? e.message : "Unknown error" };
    }
  }
}
