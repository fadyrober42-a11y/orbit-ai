import { ConnectorError, type ConnectorInfo, type MailConnector, type ReplyCheckInput, type SendEmailInput, type TokenProvider } from "./types";

const API = "https://gmail.googleapis.com/gmail/v1/users/me";

export const gmailInfo: ConnectorInfo = {
  id: "gmail",
  name: "Gmail",
  category: "Communication",
  status: "needs_configuration",
  actions: ["send_email", "send_follow_up", "check_email_reply"],
  triggers: ["new_email (planned)"],
  scopes: ["https://www.googleapis.com/auth/gmail.send", "https://www.googleapis.com/auth/gmail.readonly"],
  requires: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "OAuth consent screen with Gmail scopes"],
};

/** Build an RFC 5322 message. Header values are stripped of CR/LF to prevent header injection. */
export function buildRawMessage(input: SendEmailInput, from?: string): string {
  const clean = (s: string) => s.replace(/[\r\n]+/g, " ");
  const headers = [
    ...(from ? [`From: ${clean(from)}`] : []),
    `To: ${input.to.map(clean).join(", ")}`,
    `Subject: =?UTF-8?B?${Buffer.from(clean(input.subject), "utf8").toString("base64")}?=`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    ...(input.inReplyToRfcId ? [`In-Reply-To: ${clean(input.inReplyToRfcId)}`, `References: ${clean(input.inReplyToRfcId)}`] : []),
  ];
  const body = Buffer.from(input.body, "utf8").toString("base64").replace(/(.{76})/g, "$1\r\n");
  return Buffer.from(`${headers.join("\r\n")}\r\n\r\n${body}`, "utf8").toString("base64url");
}

export class GmailConnector implements MailConnector {
  readonly info = gmailInfo;
  readonly mode = "live" as const;
  constructor(private readonly tokens: TokenProvider, private readonly fetchImpl: typeof fetch = fetch) {}

  private async call(accountId: string, path: string, init?: RequestInit) {
    const token = await this.tokens.getAccessToken(accountId);
    const res = await this.fetchImpl(`${API}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
    if (!res.ok) {
      const retryable = res.status === 429 || res.status >= 500;
      throw new ConnectorError(`Gmail API ${res.status}`, String(res.status), retryable);
    }
    return res.json() as Promise<any>;
  }

  async sendEmail(accountId: string, input: SendEmailInput) {
    const raw = buildRawMessage(input, input.from);
    const data = await this.call(accountId, "/messages/send", {
      method: "POST",
      body: JSON.stringify({ raw, ...(input.threadId ? { threadId: input.threadId } : {}) }),
    });
    if (!data?.id || !data?.threadId) throw new ConnectorError("Gmail did not confirm the send (no message id)", "unconfirmed", true);
    return { providerMessageId: data.id as string, threadId: data.threadId as string, providerStatus: "200" };
  }

  async checkReply(accountId: string, input: ReplyCheckInput) {
    const data = await this.call(accountId, `/threads/${encodeURIComponent(input.threadId)}?format=metadata&metadataHeaders=From`);
    const since = input.since.getTime();
    for (const m of (data.messages ?? []) as any[]) {
      const from: string = (m.payload?.headers ?? []).find((h: any) => h.name?.toLowerCase() === "from")?.value ?? "";
      const isSelf = from.toLowerCase().includes(input.selfAddress.toLowerCase()) || (m.labelIds ?? []).includes("SENT");
      if (!isSelf && Number(m.internalDate) > since) return { replied: true, replyMessageId: m.id as string };
    }
    return { replied: false };
  }

  async testConnection(accountId: string) {
    try {
      const p = await this.call(accountId, "/profile");
      return { ok: true, detail: `Connected as ${p.emailAddress}` };
    } catch (e) {
      return { ok: false, detail: e instanceof Error ? e.message : "Unknown error" };
    }
  }
}
