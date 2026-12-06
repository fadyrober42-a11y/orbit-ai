# Orbit AI — Architecture

## Shape

```
Browser (Next.js UI)  ──HTTPS──▶  Next.js route handlers (/api/*)  ──▶  PostgreSQL (Prisma)
                                        │                                    ▲
                                        │ enqueue / read state               │
                                        ▼                                    │
                                   Redis (BullMQ)  ◀──────  Worker process (src/worker) ──┘
                                                                  │
                                                                  ▼
                                              Engine (src/core/engine.ts)
                                                                  │
                                              Connector registry ─┴─▶ Gmail / Outlook (official APIs)
```

The browser is only a control surface. Schedules live in Postgres (`Automation.nextRunAt`) and Redis, so
automations keep running with every browser closed, as long as the worker process is up.

## Layers (business logic is separate from presentation)

| Layer | Path | Depends on |
|---|---|---|
| Pure core (schema, scheduling, policy, engine, crypto, SSRF) | `src/core` | nothing external |
| Connectors | `src/connectors` | core types only |
| AI (provider interface, planner) | `src/ai` | core schema |
| Persistence + wiring (Prisma store, token refresh, runner) | `src/lib` | all of the above |
| Worker | `src/worker` | `src/lib` |
| HTTP API | `src/app/api` | `src/lib` |
| UI | `src/app/(app)`, `src/app/login` | API only |

`src/core/engine.ts` talks to storage through the `EngineStore` interface, so the same code runs against
Prisma in production and an in-memory store in tests.

## Request lifecycle: natural language → running automation

1. `POST /api/assistant` sends the text to the AI planner. The model sees only text; it has no database,
   credential or connector access.
2. The reply is parsed as **untrusted JSON**: strict Zod schema → business rules (min interval, required
   `maximum_attempts` for follow-ups, valid time zone) → recipient grounding (recipients must appear in the
   user's own request or saved contacts, never in fenced `<external_data>`).
3. The result is saved as a **DRAFT**. The UI shows the full preview (trigger, apps, recipients, hours, stop
   conditions, permissions, approval).
4. Only `POST /automations/:id/activate`, a user action, moves it to ACTIVE and computes `nextRunAt`.
5. The worker's 30s tick enqueues one BullMQ job per due slot with `jobId = automationId:slotISO`
   (duplicate slots are dropped by BullMQ and by the unique `(automationId, idempotencyKey)` index on `AutomationRun`).
6. `runSlot` → `executeRun` applies, in order: emergency stop → expiry → allowed hours → reply check
   (stop on reply) → max-attempts → approval policy → send with retries → provider-confirmed logging.

## Key decisions and assumptions

- **Next.js API routes instead of NestJS.** One deployable for UI + API; the engine is framework-free so it can move to NestJS later.
- **Own session auth (bcrypt + signed httpOnly JWT cookie) instead of Auth.js.** Email/password only for now. Google/Microsoft *sign-in*, MFA are not implemented (see STATUS).
- **Missed runs:** after downtime the worker runs the latest due slot once and then continues from "now"; it does not replay every missed slot at recipients.
- **DST:** intervals, daily and weekly triggers step in wall-clock time in the trigger's IANA zone via luxon, so "09:00" stays 09:00 across DST changes.
- **Sandbox is the default** for new workspaces (`Workspace.sandboxMode = true`): runs are simulated and labelled, never counted as "messages sent".
- **Provider confirmation is the only source of success.** Gmail must return a message id; Outlook creates a draft (to obtain the conversationId) and then sends it.
- **Stats are derived from `AutomationRun` / `ExecutionLog`.** "Time saved" uses a stated assumption (2 min/run) shown in the UI.

## Entity relationship diagram

```mermaid
erDiagram
  User ||--o{ WorkspaceMember : has
  Workspace ||--o{ WorkspaceMember : has
  User ||--o| UserPreferences : has
  Workspace ||--o{ ConnectedAccount : owns
  ConnectedAccount ||--o| OAuthCredential : "encrypted tokens"
  Workspace ||--o{ Automation : owns
  Automation ||--o{ AutomationVersion : versions
  Automation ||--o{ AutomationTrigger : has
  Automation ||--o{ AutomationAction : has
  Automation ||--o{ AutomationCondition : has
  Automation ||--o{ AutomationRun : executes
  AutomationRun ||--o{ ExecutionLog : logs
  AutomationRun ||--o{ ApprovalRequest : pauses_for
  Automation ||--o{ ScheduledJob : schedules
  Automation ||--o{ FollowUpCampaign : drives
  FollowUpCampaign ||--o{ FollowUpAttempt : attempts
  EmailThread ||--o{ Message : contains
  EmailThread ||--o{ FollowUpCampaign : tracked_by
  Workspace ||--o{ Reminder : owns
  Workspace ||--o{ Contact : owns
  ContactGroup ||--o{ Contact : groups
  Workspace ||--o{ CalendarEvent : owns
  Workspace ||--o{ Notification : receives
  Workspace ||--o{ AIConversation : owns
  AIConversation ||--o{ AIConversationMessage : contains
  Workspace ||--o{ WebhookEvent : receives
  Workspace ||--o{ AuditLog : records
```

Tenant isolation: every tenant-owned table carries `workspaceId`; every route handler resolves the session's
workspace server-side and filters by it (`findFirst({ where: { id, workspaceId } })`), so another tenant's
record is indistinguishable from a missing one (404).
