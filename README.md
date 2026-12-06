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

### Google OAuth (Gmail)

1. Google Cloud Console → new project → **APIs & Services → Library** → enable *Gmail API*.
2. **OAuth consent screen** → External → add scopes `gmail.send` and `gmail.readonly` → add yourself as a test user.
3. **Credentials → Create OAuth client ID** (Web). Redirect URI: `http://localhost:3000/api/oauth/google/callback`.
4. Put the client id/secret in `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.

Caveats: these are *restricted* scopes. Test mode works for up to 100 listed users; a public launch requires Google
verification and a third-party security assessment. **The authorization-code callback route is not built yet** (see STATUS).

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
