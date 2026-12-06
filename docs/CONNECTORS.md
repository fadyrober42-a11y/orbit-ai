# Connector architecture

A connector wraps one provider's official API behind `MailConnector` (`src/connectors/types.ts`):

```ts
interface MailConnector {
  info: ConnectorInfo;            // name, actions, scopes, what config it needs
  mode: "live" | "mock" | "sandbox";
  sendEmail(accountId, input): Promise<SendResult>;      // returns ids ONLY if the provider confirmed
  checkReply(accountId, input): Promise<ReplyCheckResult>;
  testConnection(accountId): Promise<{ ok, detail }>;
}
```

Rules every connector follows:

1. Never return a `SendResult` unless the provider confirmed (Gmail: message id + thread id; Outlook: draft id + conversationId, then `/send`).
2. Throw `ConnectorError(message, providerStatus, retryable)`; 429 and 5xx are retryable, other 4xx are not.
3. Get tokens only through a `TokenProvider` (decrypts and refreshes). Connectors never see raw secrets in definitions.
4. Reply detection uses the provider's own thread identifiers (Gmail `threadId`, Graph `conversationId`) and ignores the user's own messages.

## Adding a connector

1. Implement the interface (or a new capability interface for non-mail apps) in `src/connectors/<name>.ts`.
2. Register it in `createRegistry` and add its id to `ConnectorIdSchema` / `ActionSchema` in `src/core/automation-schema.ts`.
3. Test it with an injected fake `fetch`, as in `tests/connectors.test.ts`.
4. It then appears on the Integrations page with the correct status automatically.

## Modes

- `CONNECTOR_MODE=mock`: in-memory connectors, clearly labelled, sends never reach anyone.
- `CONNECTOR_MODE=live`: real APIs. A connector shows "Needs configuration" until its OAuth env vars are set.
- Sandbox (per workspace, default on, and for every "Test" button) wraps any connector so nothing leaves the system.
