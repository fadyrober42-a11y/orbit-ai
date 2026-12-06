# API reference

All endpoints are JSON. Authenticated routes need the `orbit_session` cookie. Mutations must be same-origin
with `Content-Type: application/json`. Errors: `{ "error": string, "issues"?: string[] }`.

| Method & path | Body | Returns |
|---|---|---|
| `POST /api/auth/register` | `{ email, password (≥10), name, timezone? }` | `201 { ok }` + session cookie |
| `POST /api/auth/login` | `{ email, password }` | `{ ok }` + session cookie |
| `POST /api/auth/logout` | `{}` | `{ ok }` |
| `POST /api/assistant` | `{ message, conversationId? }` | `{ kind: "draft", automationId, preview, warnings, aiProvider }` or `{ kind: "answer", reply }` |
| `GET /api/automations` | | `{ items }` incl. last 5 runs with logs |
| `POST /api/automations/:id/activate` | `{}` | `{ ok, nextRunAt, preview }` (user action only) |
| `POST /api/automations/:id/pause` | `{}` | `{ ok }` |
| `POST /api/automations/:id/test` | `{}` | sandbox run; never contacts a provider |
| `POST /api/automations/:id/run` | `{}` | run now (policy and approvals still apply); not allowed for drafts |
| `POST /api/automations/:id/duplicate` | `{}` | `201 { id }` (as DRAFT) |
| `POST /api/automations/:id/delete` | `{}` | `{ ok }` |
| `GET /api/approvals` | | pending approvals |
| `POST /api/approvals/:id` | `{ decision: "approve" \| "reject" }` | approve sends exactly the stored payload |
| `POST /api/emergency-stop` | `{ enabled: boolean }` | `{ ok, emergencyStop }` |
| `GET /api/dashboard` | | cards + lists, computed from stored data |
| `GET /api/integrations` | | built connectors (status/mode) + planned ones |
| `POST /api/webhooks/:source` | raw JSON | headers: `x-orbit-workspace`, `x-orbit-delivery`, `x-orbit-signature: sha256=<hmac>` |

## Automation definition (abridged)

```json
{
  "name": "Professor Email Follow-Up",
  "trigger": { "type": "interval", "every": 3, "unit": "hours", "timezone": "Africa/Cairo" },
  "actions": [
    { "type": "check_email_reply", "connector": "gmail" },
    { "type": "send_follow_up", "connector": "gmail", "vary_message": true }
  ],
  "conditions": { "allowed_hours": { "start": "09:00", "end": "22:00" } },
  "stop_conditions": { "reply_received": true, "maximum_attempts": 4 },
  "approval": { "required_before_activation": true }
}
```

Triggers: `once`, `interval` (≥15 min), `daily`, `weekly`, `webhook`.
Actions: `send_email`, `check_email_reply`, `send_follow_up`, `create_reminder`.
