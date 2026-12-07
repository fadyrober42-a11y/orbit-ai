# Orbit AI

A personal assistant that turns plain-language requests ("follow up with my professor every 3 hours until
he replies, max 4 attempts") into validated automations that run on a persistent background scheduler.

> **Read `docs/STATUS.md` first.** This repository is the Phase 1 foundation, not the full product in the
> master prompt. The core engine is tested; the database/worker/UI layer was written but could not be run in the
> environment where it was built. Most later-phase features are not built.

## What works today

- Natural language → strictly validated automation draft → preview → explicit user activation.
- Scheduling with IANA time zones, DST-safe stepping, allowed-hours windows, missed-run policy, idempotent slots.
- Follow-up engine: reply detection stops the campaign, max attempts, varied wording, same-thread replies, retries with backoff.
- Approval system with Manual / Assisted / Autonomous levels, bulk-send protection, emergency stop, sandbox mode.
- Gmail and Outlook connectors (official APIs), a mock mode for development, and an honest Integrations page.
- Encrypted token storage, SSRF guard, webhook signature verification, prompt-injection grounding.

## Quick start (local)

Requirements: Node 20+, Docker.

```bash
cp .env.example .env
# generate secrets
openssl rand -base64 32   # → TOKEN_ENCRYPTION_KEY
openssl rand -base64 48   # → SESSION_SECRET
docker compose up -d      # Postgres 16 + Redis 7
npm install
npx prisma migrate dev --name init   # creates migrations from prisma/schema.prisma
npm run db:seed                      # automation templates
npm run dev                          # http://localhost:3000
npm run worker                       # in a second terminal: the scheduler
```

With defaults (`CONNECTOR_MODE=mock`, `AI_PROVIDER=mock`) everything runs with no external accounts. Register,
open **AI Assistant**, try: *Follow up with prof@example.com every three hours, up to 4 attempts*, then
**Activate** and use **Test (sandbox)** on the Automations page.

```bash
npm test          # 62 tests, no database needed
npm run typecheck
```

## Configuration

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (Docker default in `.env.example`; Supabase/Neon/Railway URLs work too) |
| `REDIS_URL` | Redis for BullMQ (Upstash/Railway/Redis Cloud work; BullMQ needs a non-serverless Redis with `maxmemory-policy noeviction`) |
| `SESSION_SECRET` | ≥32 chars, signs session cookies |
| `TOKEN_ENCRYPTION_KEY` | base64 of 32 random bytes; encrypts OAuth tokens. Losing it makes stored tokens unreadable |
| `CONNECTOR_MODE` | `mock` (default) or `live` |
| `AI_PROVIDER`, `ANTHROPIC_API_KEY`, `AI_MODEL` | `anthropic` for real language understanding |

### Connect a real Gmail account

1. Create or select a Google Cloud project and enable the Gmail API.
2. Configure the OAuth consent screen. For a personal test with an External app in Testing, add your Gmail account as a test user.
3. Create an OAuth client of type **Web application**. Add `https://YOUR-ORBIT-DOMAIN/api/oauth/google/callback` as an authorized redirect URI.
4. In the host's environment variables, set `APP_URL` to `https://YOUR-ORBIT-DOMAIN` and add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `TOKEN_ENCRYPTION_KEY`. Generate the encryption key with `openssl rand -base64 32` or another cryptographically secure generator that produces 32 bytes encoded as base64.
5. Redeploy, then open **Integrations → Connect Gmail**. Grant the requested sending permission. Return to Orbit and choose the connected mailbox when composing a message.

The manual Gmail form sends after the user confirms the sender and recipient. It uses `gmail.send` and the Google account's email address. Keep `CONNECTOR_MODE=mock` for automation testing. Automated reply detection additionally needs read permission and a deployed scheduler.

### Connect Google Calendar

1. In the same Google Cloud project used for Gmail, enable the Google Calendar API.
2. In **Google Auth Platform → Data Access**, add `https://www.googleapis.com/auth/calendar.events.owned`.
3. Open **Orbit → Integrations → Connect Google Calendar**. Approve access to events on calendars you own.
4. Choose your account to view upcoming events or add an event to your primary calendar. Orbit asks for confirmation before creating an event.

Calendar uses the same Google OAuth client and callback as Gmail. People can approve each integration separately.

### Microsoft OAuth (Outlook)

1. Azure Portal → **App registrations → New registration** (accounts in any org directory and personal accounts).
2. Redirect URI (Web): `http://localhost:3000/api/oauth/microsoft/callback`.
3. **API permissions** → Microsoft Graph → delegated `Mail.Send`, `Mail.Read`, `offline_access`.
4. **Certificates & secrets** → new client secret → set `MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET`.

### AI providers

Set `AI_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`, and optionally `AI_MODEL`. The provider interface in
`src/ai/provider.ts` is the seam for adding OpenAI/Gemini/local models.

### Background worker

`npm run worker` runs a 30-second tick that enqueues due automations into BullMQ (retries with exponential backoff,
failures land in the `orbit-dead-letter` queue). It must run as its own long-lived process.

## Deployment

- **Web:** Vercel (or any Node host): `npm run build && npm start`; set the env vars; `npx prisma migrate deploy` on release.
- **Worker:** Railway / Render / Fly.io as a separate service running `npm run worker` with the same env vars.
- **Data:** managed Postgres and Redis. Keep `CONNECTOR_MODE=mock` until OAuth is configured and tested.

## Layout

```
prisma/        schema + seed
src/core/      pure logic: schema, schedule, policy, engine, crypto, ssrf
src/connectors Gmail, Outlook, mock/sandbox, registry
src/ai/        provider interface, Anthropic, mock, planner
src/lib/       env, db, session, runner (Prisma store), services
src/worker/    BullMQ scheduler
src/app/       Next.js pages and API routes
tests/         vitest suites (62 tests)
docs/          ARCHITECTURE (with ER diagram), SECURITY, API, CONNECTORS, STATUS
```

### Trial, reminders, and account recovery

The public homepage is at `/`, the workspace starts at `/dashboard`, and the planned
Orbit Pro subscription is listed at `/pricing`. The 30-day trial starts on account
creation, with an equivalent trial for accounts already registered at rollout.
The pricing page does not accept payments. In-app reminders appear in the
workspace while Orbit is open. Google account recovery uses the configured
Google OAuth client and its existing callback. Google must verify an authoritative
email that matches the existing Orbit account.

To enable password reset email, verify an Orbit sender domain in Resend, set
`RESEND_API_KEY` and `RECOVERY_FROM_EMAIL`, and set `APP_URL` to the public HTTPS URL for the
same deployment. Use a dedicated verified sender for production. Recovery links
are single-use and expire within 30 minutes. No database schema update is needed.
Existing sessions created before this release will require signing in again.

### Cloud scheduling and connected services

Run the existing hosted worker or configure an external minute-level job to call
`GET /api/jobs/tick` with `Authorization: Bearer <ORBIT_SCHEDULER_SECRET>`. Use a
secret of at least 32 characters and set `ORBIT_SCHEDULER_ENABLED=true` after the
job is operational. Sandbox tests do not activate drafts. WhatsApp and Instagram
accept one reviewed, one-time action per draft. WhatsApp uses approved templates
without variables and an opted-in recipient. Instagram supports a public image
URL for a photo post or image story. Enter each workspace’s Meta access token and
account ID under Integrations. Apple Calendar can subscribe to the private Orbit
reminder feed or import separate .ics files.

Enable conversational replies with `AI_PROVIDER=anthropic`, an
`ANTHROPIC_API_KEY` and an available `AI_MODEL`. Built-in reminders and calendar
commands remain available without a model key.

For billing, configure a Paddle account and approved default checkout page
(`/pricing`), a $10 USD monthly price without a Paddle trial, the Paddle API key
and client-side token, and a signed subscription events destination at
`/api/billing/webhook`. Configure the four Paddle values in the environment.
Orbit’s separate free trial does not auto-enroll anyone in paid billing.
Sandbox webhooks do not unlock production Pro access.

Email verification and reset links are sent to the account’s registered email
after the Resend sender is configured. The signed-in Your data page exports
workspace reminders and summaries. Postgres stores accounts in `User` and
`WorkspaceMember`, reminders in `Reminder`, automations in `Automation` and
`AutomationRun`, and chats in `AIConversation` and `AIConversationMessage`.

### Live AI chat

On Vercel, Orbit uses the deployment OIDC token to authenticate to AI Gateway.
Local development can set `AI_GATEWAY_API_KEY`. Keep `ANTHROPIC_API_KEY` and
`AI_PROVIDER=anthropic` if you prefer to configure the existing Anthropic provider
for signed-in chat. The public `/try` page uses the gateway. Chat usage is capped
in PostgreSQL at 1,000 requests per calendar month, with smaller daily per-account
and per-guest limits. The quota log stores hashed identifiers and counts only.
