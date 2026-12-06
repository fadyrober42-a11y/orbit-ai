# Security notes

## Implemented (and covered by tests where marked ✔)

| Area | Control |
|---|---|
| Tokens at rest | AES-256-GCM with random IV per value; `TOKEN_ENCRYPTION_KEY` from env; tamper detection ✔ |
| Credentials in workflows | Definitions reference a `ConnectedAccount` id only; schema is `.strict()` so unknown fields (e.g. a smuggled token) are rejected ✔ |
| Passwords | bcrypt (cost 12); identical error for unknown user / wrong password |
| Sessions | HS256-signed JWT in `httpOnly`, `SameSite=Lax`, `Secure` (prod) cookie, 7-day expiry |
| CSRF | SameSite cookie + same-origin check + required `application/json` on mutations |
| AuthZ / tenant isolation | `requireSession()` verifies workspace membership; all queries filter by `workspaceId` |
| Input validation | Zod on every request body and on AI output ✔ |
| SQL injection | Prisma parameterised queries; no raw SQL |
| XSS | React escaping; no `dangerouslySetInnerHTML` |
| SSRF | `assertSafeUrl` blocks non-http(s), credentials, localhost, private/link-local/reserved IPs ✔ |
| Webhooks | HMAC-SHA256, constant-time compare ✔; duplicate deliveries ignored by `(source, deliveryId)` |
| Prompt injection | Untrusted text fenced in `<external_data>` and labelled; recipients must be grounded in the user's own request or contacts ✔; AI output is a draft only; the model has no tool access |
| Email header injection | CR/LF stripped from addresses and subject ✔ |
| Log hygiene | `redact()` strips bearer tokens/API keys from stored error messages ✔; logs never store message bodies |
| Rate limiting | Auth, assistant, test and manual-run endpoints (in-memory, per process) |
| Anti-spam | 15-minute minimum interval; `maximum_attempts` required for follow-ups; bulk (>5) sends always need approval ✔ |
| Approvals / autonomy | Manual / Assisted / Autonomous levels; per-send approval; AI cannot activate ✔; atomic approval claim prevents double-send |
| Emergency stop | Checked by both the worker tick and the engine ✔ |
| Audit | Activation, pause, deletion, approvals and emergency stop write `AuditLog` rows |

## Known gaps (do these before real users)

- **DNS rebinding:** `assertSafeUrl` checks the literal host only. Outbound HTTP nodes must resolve DNS and pin the connection to the resolved public IP.
- **Rate limiter is per process.** Use a Redis-backed limiter with multiple instances.
- **No OAuth connect flow yet.** `OAuthCredential` rows and token refresh exist, but the authorization-code + PKCE + `state` endpoints to create them are not built.
- **Webhook secrets** are read from `WEBHOOK_SECRET_<workspaceId>` env vars as a placeholder; they need per-workspace storage (encrypted).
- **No MFA, no Google/Microsoft sign-in, no account deletion / data export endpoints, no retention job** (the `retentionDays` column exists but nothing enforces it).
- **Key rotation:** ciphertext is versioned (`v1.`) but there is no rotation tooling.
- No dependency audit or penetration test has been done.
