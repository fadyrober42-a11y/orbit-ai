# Feature implementation status

Legend: ✅ implemented and tested here · 🟡 implemented, **not executed in the build environment** · 🔶 partial · ⬜ not built

**Important:** the sandbox this was built in could not download Prisma's engine binaries, so the database-backed
layer (`src/lib`, `src/worker`, `src/app`) was written and type-checked but **never run against Postgres/Redis**.
The pure core (engine, scheduling, schema, AI planner, connectors against mocked HTTP, security helpers) is
covered by 62 passing tests. Expect to fix small integration issues on the first real run.

## Phase 1 — MVP

| Feature | Status | Notes |
|---|---|---|
| Automation schema + validation + preview | ✅ | strict Zod + business rules |
| AI planner (NL → draft) | ✅ core / 🟡 route | Anthropic provider and mock provider. Quoted one-off Gmail commands create a reviewable draft without an AI key. |
| Scheduling (once/interval/daily/weekly, tz, DST, allowed hours, missed-run policy) | ✅ | **monthly, yearly, cron, business-hours presets, date ranges: ⬜** |
| Execution engine (reply stop, max attempts, retries/backoff, idempotency, sandbox) | ✅ | |
| Approvals + autonomy levels + emergency stop | ✅ core / 🟡 API+UI | |
| Gmail connector | 🔶 | Google sign-in and user-confirmed manual sending implemented. The live Google flow requires OAuth configuration and an account test. |
| Outlook connector | 🔶 | same as Gmail (Microsoft Graph) |
| Persistent scheduling + worker (BullMQ, retries, dead-letter queue) | 🟡 | |
| Prisma schema (all 29 requested entities + SentMessageKey) | 🟡 | `prisma validate`/`migrate` not run; create migrations with `npm run db:migrate` |
| Auth (email + password, sessions) | 🟡 | Google/Microsoft sign-in ⬜, MFA ⬜ |
| Dashboard with real stats | 🟡 | |
| Assistant page | 🟡 | single-turn drafting; conversation history is saved but not re-loaded in the UI; no memory feature |
| Automations page (activate/pause/test/run/duplicate/delete/history) | 🟡 | editing a definition in the UI ⬜, folders ⬜ |
| Personal reminders | 🔶 | engine creates `Reminder` rows; no reminders page, no delivery channels |
| Execution logs | 🔶 | stored and shown per run; no filter/export page |
| Tests | ✅ | 62 tests; auth, tenant-isolation, token-refresh, webhook-route and e2e DB tests ⬜ |

## Later phases

| Feature | Status |
|---|---|
| Google Calendar | 🔶 | Connect an account, view upcoming primary-calendar events and create single events. Live testing requires the Google Calendar API and event permission. |
| Outlook Calendar / Telegram / Sheets / Drive | ⬜ listed as "planned" on the Integrations page |
| Contacts UI, follow-up center UI (data model + engine exist), templates UI (seed exists), analytics page | ⬜ |
| Visual workflow builder (React Flow), branching, HTTP/webhook nodes | ⬜ |
| Unified inbox, Slack, Teams, WhatsApp | ⬜ |
| Calendar views, reminders channels (Telegram, push, SMS) | ⬜ |
| Command palette, Arabic/RTL, onboarding, PWA | ⬜ |
| Multi-workspace UI, billing, admin dashboard | ⬜ (schema supports multiple workspaces) |
| Tailwind / shadcn/ui | ⬜ plain CSS with a purple/blue theme and dark mode instead |

## Needs external credentials or approval

- Google Cloud OAuth client and consent screen. See the Gmail setup instructions in the README for manual sending.
- Azure app registration (Microsoft Graph `Mail.Send`, `Mail.Read`).
- Anthropic API key (or keep `AI_PROVIDER=mock`).
- Managed Postgres and Redis for deployment.
