import { DateTime } from "luxon";

export interface CalendarDraft {
  title: string;
  start: string;
  end: string;
  timezone: string;
}

const startCommand = /^(?:please\s+)?(?:add|create|schedule|book|set up)\s+/i;
const datedCommand = /^(?<title>.+?)\s+(?:on\s+)?(?<date>today|tomorrow|\d{4}-\d{2}-\d{2})\s+(?:at\s+)?(?<hour>\d{1,2})(?::(?<minute>\d{2}))?\s*(?<period>[ap]\.?m\.?)?(?:\s+for\s+(?<duration>\d+)\s*(?<unit>minutes?|mins?|hours?|hrs?))?\s*(?:on\s+(?:my\s+)?(?:google\s+)?calendar)?[.!?]?$/i;
const example = 'Try “Schedule German study tomorrow at 5 PM” or “Schedule German study tomorrow at 17:00.”';

export function draftCalendarCommand(text: string, timezone: string, now = new Date()) {
  const input = text.trim();
  if (!startCommand.test(input)) return null;
  const command = input.replace(startCommand, "");
  // Leave mail, reminder, and recurring automation requests to their existing planner.
  if (/^(?:(?:an?|my|the)\s+)?(?:email|gmail|follow[- ]?up|reminder|automation)\b/i.test(command) ||
      /\bevery\s+(?:\d|day|week|month|year|morning|evening)/i.test(command)) return null;
  const match = datedCommand.exec(command)?.groups;
  if (!match) {
    if (!/\b(?:event|calendar|meeting|appointment|today|tomorrow|\d{4}-\d{2}-\d{2})\b/i.test(command)) return null;
    return { kind: "clarify" as const, reply: `I need the event title, date, and start time. ${example}` };
  }

  const { date, period, unit } = match;
  const title = (match.title ?? "").replace(/^an?\s+(?:calendar\s+)?event\s+(?:called|named)\s+/i, "").replace(/^["“]|["”]$/g, "").trim();
  const rawHour = match.hour ?? "";
  const minute = Number(match.minute ?? 0);
  let hour = Number(rawHour);
  const duration = match.duration ? Number(match.duration) * (/^(?:h|hr|hour)/i.test(unit ?? "") ? 60 : 1) : 60;

  if (!title || title.length > 250 || hour > 23 || minute > 59 || duration < 1 || duration > 1440 ||
      (period && (hour < 1 || hour > 12))) {
    return { kind: "clarify" as const, reply: `Check the title, time, and duration. ${example}` };
  }

  if (!period && hour >= 1 && hour <= 12 && (!match.minute || !rawHour.startsWith("0"))) {
    const suffix = match.duration ? ` for ${match.duration} ${unit}` : "";
    const request = `Schedule ${title} ${date} at ${hour}${match.minute ? ":" + match.minute : ""}`;
    return {
      kind: "clarify" as const,
      reply: "Did you mean AM or PM?",
      choices: {
        AM: `${request} AM${suffix}`,
        PM: `${request} PM${suffix}`,
      },
    };
  }

  if (period) hour = hour % 12 + (period.toLowerCase().startsWith("p") ? 12 : 0);
  const local = DateTime.fromJSDate(now, { zone: timezone });
  const day = date?.toLowerCase() === "today" ? local
    : date?.toLowerCase() === "tomorrow" ? local.plus({ days: 1 })
    : DateTime.fromISO(date ?? "", { zone: timezone });
  const start = day.set({ hour, minute, second: 0, millisecond: 0 });
  if (!start.isValid || start.hour !== hour || start.minute !== minute || start.toMillis() <= now.getTime()) {
    return { kind: "clarify" as const, reply: `Choose a valid future time in ${timezone}. ${example}` };
  }
  if (start.getPossibleOffsets().length > 1) {
    return { kind: "clarify" as const, reply: "That time occurs twice because the clocks change. Choose a different time." };
  }
  const end = start.plus({ minutes: duration });
  const draft: CalendarDraft = { title, start: start.toISO()!, end: end.toISO()!, timezone };
  return { kind: "draft" as const, draft };
}
