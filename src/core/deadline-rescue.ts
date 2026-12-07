import { DateTime } from "luxon";
import type { CalendarDraft } from "@/ai/calendar-command";

interface DeadlineInput {
  delivery: string;
  reply: string;
  workHours: number;
  timezone: string;
}

export function planDeadlineRescue(input: DeadlineInput, now = new Date()) {
  function localTime(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
    const date = DateTime.fromISO(value, { zone: input.timezone });
    if (!date.isValid || date.toFormat("yyyy-MM-dd'T'HH:mm") !== value ||
        date.getPossibleOffsets().length !== 1) return null;
    return date;
  }

  const delivery = localTime(input.delivery);
  const reply = localTime(input.reply);
  if (!delivery || !reply) throw new Error("Choose valid, unambiguous date and time values.");
  if (delivery.toMillis() <= now.getTime()) throw new Error("Choose a delivery deadline in the future.");
  if (!Number.isInteger(input.workHours * 2) || input.workHours < 0.5 || input.workHours > 168) {
    throw new Error("Enter 0.5 to 168 hours in half-hour increments.");
  }

  const cutoff = delivery.minus({ hours: input.workHours });
  const cutoffPassed = cutoff.toMillis() <= now.getTime();
  const replyTooLate = reply.toMillis() > cutoff.toMillis();
  const reminder = cutoff.minus({ hours: 1 });
  const reminderDraft: CalendarDraft | undefined = reminder.toMillis() > now.getTime() ? {
    title: "Check for client approval",
    start: reminder.toISO()!,
    end: reminder.plus({ minutes: 15 }).toISO()!,
    timezone: input.timezone,
  } : undefined;

  return { cutoff: cutoff.toJSDate(), cutoffPassed, replyTooLate, reminderDraft };
}
