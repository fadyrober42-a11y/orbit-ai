import type { AIProvider, AIResult } from "./provider";

/**
 * Deterministic stand-in so the app runs without an API key. It only understands a few
 * phrasings and says so; it is selected only when AI_PROVIDER=mock and the UI labels it.
 * It reads the user's request from the <user_request> block the planner builds.
 */
export class MockAIProvider implements AIProvider {
  readonly name = "mock";
  constructor(private readonly timezone = "UTC") {}

  async complete(args: { system: string; messages: { role: string; content: string }[] }): Promise<AIResult> {
    const last = args.messages[args.messages.length - 1]?.content ?? "";
    const request = /<user_request>([\s\S]*?)<\/user_request>/.exec(last)?.[1]?.trim() ?? last;
    const text = JSON.stringify(parseRequest(request, this.timezone));
    return { text, inputTokens: 0, outputTokens: 0, model: "mock" };
  }
}

const emailRe = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

function parseRequest(text: string, tz: string) {
  const lower = text.toLowerCase();
  const email = emailRe.exec(text)?.[0];
  const every = /every\s+(\w+)\s+(minute|hour|day)s?/.exec(lower);
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, twelve: 12 };

  if (/follow.?up/.test(lower) && email) {
    const n = every ? (words[every[1]!] ?? Number(every[1])) || 3 : 3;
    const unit = every ? (every[2] === "minute" ? "minutes" : every[2] === "day" ? "days" : "hours") : "hours";
    const max = /(\d+)\s*(attempts|times)/.exec(lower)?.[1];
    return {
      name: `Follow-up: ${email}`,
      trigger: { type: "interval", every: n, unit, timezone: tz },
      actions: [
        { type: "check_email_reply", connector: "gmail" },
        { type: "send_follow_up", connector: "gmail", vary_message: true },
      ],
      conditions: { allowed_hours: { start: "09:00", end: "22:00" } },
      stop_conditions: { reply_received: true, maximum_attempts: max ? Number(max) : 4 },
      approval: { required_before_activation: true, required_before_each_send: false },
    };
  }
  if (/remind/.test(lower)) {
    return {
      name: text.slice(0, 60),
      trigger: { type: "daily", time: "09:00", timezone: tz },
      actions: [{ type: "create_reminder", title: text.slice(0, 120) }],
      stop_conditions: {},
      approval: { required_before_activation: true },
    };
  }
  return { error: "The mock AI provider only understands follow-up and reminder requests. Set AI_PROVIDER=anthropic for full natural language." };
}
