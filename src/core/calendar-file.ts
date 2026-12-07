function dateValue(value: string | Date) {
  return new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}
function content(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/\r\n|[\r\n]/g, "\\n").replace(/[;,]/g, "\\$&");
}
function fold(line: string) {
  const encoder = new TextEncoder();
  let width = 0;
  let out = "";
  for (const character of line) {
    const bytes = encoder.encode(character).length;
    if (width + bytes > 75) {
      out += "\r\n ";
      width = 1;
    }
    out += character;
    width += bytes;
  }
  return out;
}
type CalendarEvent = { title: string; start: string; end: string };
function eventLines(event: CalendarEvent, uid: string, alert: boolean, now: Date) {
  const title = content(event.title);
  const lines = [
    "BEGIN:VEVENT", `UID:${content(uid)}@orbit`, `DTSTAMP:${dateValue(now)}`,
    `DTSTART:${dateValue(event.start)}`, `DTEND:${dateValue(event.end)}`, `SUMMARY:${title}`,
  ];
  if (alert) lines.push("BEGIN:VALARM", "TRIGGER:PT0M", "ACTION:DISPLAY", `DESCRIPTION:${title}`, "END:VALARM");
  return [...lines, "END:VEVENT"];
}
function serialize(lines: string[]) {
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Orbit AI//Calendar//EN", "CALSCALE:GREGORIAN",
    ...lines, "END:VCALENDAR", ""].map(fold).join("\r\n");
}
export function calendarFile(event: CalendarEvent, uid: string, alert: boolean, now = new Date()) {
  return serialize(eventLines(event, uid, alert, now));
}
export function calendarFeed(events: Array<CalendarEvent & { uid: string }>, now = new Date()) {
  return serialize(["X-WR-CALNAME:Orbit reminders", ...events.flatMap((event) => eventLines(event, event.uid, true, now))]);
}
