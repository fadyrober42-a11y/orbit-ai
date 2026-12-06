/**
 * Connector contract. A connector wraps ONE provider's official API. Core code never calls a
 * provider directly; it goes through a registry of these. To add an integration, implement
 * `MailConnector` (or a new capability interface) and register it — nothing else changes.
 */

export type ConnectorStatus = "working" | "needs_configuration" | "planned";

export interface ConnectorInfo {
  id: string;
  name: string;
  category: string;
  status: ConnectorStatus;
  actions: string[];
  triggers: string[];
  scopes: string[];
  /** Env vars or setup needed before this can be used live. */
  requires: string[];
}

export interface SendEmailInput {
  from?: string;
  to: string[];
  subject: string;
  body: string;
  /** Provider thread id to keep a follow-up in the same conversation. */
  threadId?: string;
  /** RFC 5322 Message-ID of the message being followed up (for In-Reply-To / References). */
  inReplyToRfcId?: string;
}

/** Only returned when the PROVIDER confirmed the action. Never synthesised by the engine. */
export interface SendResult {
  providerMessageId: string;
  threadId: string;
  rfcMessageId?: string;
  providerStatus: string;
}

export interface ReplyCheckInput {
  threadId: string;
  /** Only replies strictly after this instant count. */
  since: Date;
  /** Our own address, so our own messages are not mistaken for replies. */
  selfAddress: string;
}

export interface ReplyCheckResult {
  replied: boolean;
  replyMessageId?: string;
}

export interface MailConnector {
  readonly info: ConnectorInfo;
  readonly mode: "live" | "mock" | "sandbox";
  sendEmail(accountId: string, input: SendEmailInput): Promise<SendResult>;
  checkReply(accountId: string, input: ReplyCheckInput): Promise<ReplyCheckResult>;
  testConnection(accountId: string): Promise<{ ok: boolean; detail: string }>;
}

/** Supplies a valid (refreshed if needed) access token. Implemented against the DB in production. */
export interface TokenProvider {
  getAccessToken(accountId: string): Promise<string>;
}

export class ConnectorError extends Error {
  constructor(
    message: string,
    public readonly providerStatus: string,
    public readonly retryable: boolean,
  ) {
    super(message);
  }
}
