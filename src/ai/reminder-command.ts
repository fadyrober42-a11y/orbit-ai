import { draftCalendarCommand } from "./calendar-command";

export function draftReminderCommand(input: string, timezone: string, now = new Date()) {
  const match = /^(?:please\s+)?remind me to\s+(.+)/i.exec(input.trim());
  if (!match) return null;
  const request = match[1]!;
  if (/\bevery\s+(?:\d|day|week|month|year|morning|evening)/i.test(request)) return null;
  const prefix = "Schedule Orbit task ";
  const parsed = draftCalendarCommand(prefix + request, timezone, now);
  if (parsed?.kind === "draft") return {
    kind: "draft" as const,
    draft: { title: parsed.draft.title.slice("Orbit task ".length), dueAt: parsed.draft.start, timezone },
  };
  if (parsed?.choices) return {
    kind: "clarify" as const, reply: parsed.reply,
    choices: { AM: "Remind me to " + parsed.choices.AM.slice(prefix.length), PM: "Remind me to " + parsed.choices.PM.slice(prefix.length) },
  };
  return { kind: "clarify" as const, reply: "What should I remind you about, and when? Try “Remind me to check in with Maya tomorrow at 6 PM.”" };
}
