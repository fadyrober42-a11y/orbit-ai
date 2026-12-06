import { ConnectorError, type ConnectorInfo, type MailConnector, type ReplyCheckInput, type SendEmailInput } from "./types";

/**
 * In-memory connector for development and tests. Clearly mode="mock": the UI labels anything
 * it produces as simulated. It is never selected when CONNECTOR_MODE=live.
 */
export class MockMailConnector implements MailConnector {
  readonly mode = "mock" as const;
  readonly sent: Array<SendEmailInput & { providerMessageId: string; threadId: string }> = [];
  private replies = new Set<string>();
  failNext = 0; // number of upcoming sends to fail (retry tests)
  private n = 0;

  constructor(readonly info: ConnectorInfo) {}

  async sendEmail(_accountId: string, input: SendEmailInput) {
    if (this.failNext > 0) {
      this.failNext--;
      throw new ConnectorError("Mock provider 503", "503", true);
    }
    this.n++;
    const threadId = input.threadId ?? `mock-thread-${this.n}`;
    const providerMessageId = `mock-msg-${this.n}`;
    this.sent.push({ ...input, providerMessageId, threadId });
    return { providerMessageId, threadId, rfcMessageId: `<${providerMessageId}@mock.local>`, providerStatus: "mock-200" };
  }

  /** Test helper: pretend the recipient replied in this thread. */
  simulateReply(threadId: string) {
    this.replies.add(threadId);
  }

  async checkReply(_accountId: string, input: ReplyCheckInput) {
    return this.replies.has(input.threadId) ? { replied: true, replyMessageId: `mock-reply-${input.threadId}` } : { replied: false };
  }

  async testConnection() {
    return { ok: true, detail: "Mock connector (no real provider contacted)" };
  }
}

/** Sandbox wrapper: validates and logs, never contacts a provider, never reports a send as real. */
export class SandboxMailConnector implements MailConnector {
  readonly mode = "sandbox" as const;
  readonly info: ConnectorInfo;
  readonly wouldSend: SendEmailInput[] = [];
  constructor(inner: MailConnector) {
    this.info = inner.info;
  }
  async sendEmail(_a: string, input: SendEmailInput) {
    this.wouldSend.push(input);
    const id = `sandbox-${this.wouldSend.length}`;
    return { providerMessageId: id, threadId: input.threadId ?? `sandbox-thread-${this.wouldSend.length}`, providerStatus: "sandbox-simulated" };
  }
  async checkReply() {
    return { replied: false };
  }
  async testConnection() {
    return { ok: true, detail: "Sandbox: no provider contacted" };
  }
}
