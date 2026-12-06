import { DateTime } from "luxon";
import type { Trigger, AutomationDefinition } from "./automation-schema";

/**
 * Pure scheduling logic. All computation happens in the trigger's IANA time zone via
 * luxon, so daylight-saving shifts are handled by the tz database rather than by
 * adding fixed offsets.
 */

export interface AllowedHours {
  start: string; // HH:MM
  end: string; // HH:MM (may be earlier than start for overnight windows)
}

function minutesOfDay(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function isWithinAllowedHours(at: Date, tz: string, hours?: AllowedHours): boolean {
  if (!hours) return true;
  const local = DateTime.fromJSDate(at, { zone: tz });
  const cur = local.hour * 60 + local.minute;
  const s = minutesOfDay(hours.start);
  const e = minutesOfDay(hours.end);
  return s < e ? cur >= s && cur < e : cur >= s || cur < e;
}

/** Move `at` forward to the next instant inside the allowed window. */
export function nextAllowedInstant(at: Date, tz: string, hours?: AllowedHours): Date {
  if (!hours || isWithinAllowedHours(at, tz, hours)) return at;
  const local = DateTime.fromJSDate(at, { zone: tz });
  const [h, m] = hours.start.split(":").map(Number);
  let candidate = local.set({ hour: h ?? 0, minute: m ?? 0, second: 0, millisecond: 0 });
  if (candidate <= local) candidate = candidate.plus({ days: 1 }).set({ hour: h ?? 0, minute: m ?? 0 });
  return candidate.toJSDate();
}

/**
 * Next fire time strictly after `after`. Returns null for one-shot triggers already past,
 * and for webhook triggers (event driven).
 * `anchor` is the activation time; interval triggers step from it.
 */
export function nextRun(trigger: Trigger, after: Date, anchor: Date = after, hours?: AllowedHours): Date | null {
  switch (trigger.type) {
    case "webhook":
      return null;
    case "once": {
      const at = DateTime.fromISO(trigger.at, { setZone: true }).toJSDate();
      return at > after ? at : null;
    }
    case "interval": {
      const step = trigger.unit === "minutes" ? { minutes: trigger.every } : trigger.unit === "hours" ? { hours: trigger.every } : { days: trigger.every };
      // Step in wall-clock time in the zone so "every 1 day" survives DST changes.
      let t = DateTime.fromJSDate(anchor, { zone: trigger.timezone }).plus(step);
      let guard = 0;
      while (t.toJSDate() <= after && guard++ < 100_000) t = t.plus(step);
      return nextAllowedInstant(t.toJSDate(), trigger.timezone, hours);
    }
    case "daily": {
      const [h, m] = trigger.time.split(":").map(Number);
      const local = DateTime.fromJSDate(after, { zone: trigger.timezone });
      let t = local.set({ hour: h ?? 0, minute: m ?? 0, second: 0, millisecond: 0 });
      if (t.toJSDate() <= after) t = t.plus({ days: 1 }).set({ hour: h ?? 0, minute: m ?? 0 });
      return t.toJSDate();
    }
    case "weekly": {
      const [h, m] = trigger.time.split(":").map(Number);
      const local = DateTime.fromJSDate(after, { zone: trigger.timezone });
      for (let i = 0; i <= 7; i++) {
        const day = local.plus({ days: i }).set({ hour: h ?? 0, minute: m ?? 0, second: 0, millisecond: 0 });
        if (trigger.weekdays.includes(day.weekday) && day.toJSDate() > after) return day.toJSDate();
      }
      return null;
    }
  }
}

/** Slots that were due but missed (e.g. worker was down). Capped so a long outage cannot flood. */
export function missedRuns(def: AutomationDefinition, lastRunAt: Date, now: Date, cap = 1): Date[] {
  const out: Date[] = [];
  let cursor = lastRunAt;
  for (let i = 0; i < 1000; i++) {
    const n = nextRun(def.trigger, cursor, lastRunAt, def.conditions.allowed_hours);
    if (!n || n > now) break;
    out.push(n);
    cursor = n;
  }
  // Catch up at most `cap` most-recent slots: running every missed slot would spam recipients.
  return out.slice(-cap);
}

/** Deterministic key so the same slot can never create two runs. */
export function idempotencyKey(automationId: string, slot: Date): string {
  return `${automationId}:${slot.toISOString()}`;
}
