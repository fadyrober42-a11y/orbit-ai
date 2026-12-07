import { requireTrial } from "@/lib/trial-access";
import { z } from "zod";
import { db } from "@/lib/db";
import { calendarEventScope, googleOAuthConfig, requireMailAdmin } from "@/lib/google-oauth";
import { body, handle, HttpError, json, rateLimit, requireSession } from "@/lib/http";
import { tokenProvider } from "@/lib/services";

const EventsURL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const EventInput = z.object({
  accountId: z.string().min(1),
  eventId: z.string().regex(/^[a-f0-9]{32}$/),
  title: z.string().trim().min(1).max(250),
  start: z.string().datetime({ offset: true }),
  end: z.string().datetime({ offset: true }),
  notifyAtStart: z.boolean().optional(),
}).refine((event) => Date.parse(event.end) > Date.parse(event.start), { message: "End time must be after start time." });

const EventTime = z.object({ date: z.string().optional(), dateTime: z.string().optional() });
const Event = z.object({ id: z.string(), summary: z.string().optional(), start: EventTime, end: EventTime });
const List = z.object({ items: z.array(Event).optional() });

async function calendarHeaders(accountId: string | null, writing = false) {
  const session = await requireSession();
  if (writing) await requireTrial(session.userId, session.workspaceId);
  await requireMailAdmin(session);
  rateLimit(`calendar:${session.workspaceId}`, 30, 60_000);
  if (!accountId) throw new HttpError(400, "Choose a Google Calendar account.");
  const account = await db.connectedAccount.findFirst({
    where: {
      id: accountId, workspaceId: session.workspaceId, provider: "google_calendar",
      status: "CONNECTED", scopes: { has: calendarEventScope },
    },
    select: { workspace: { select: { emergencyStop: true } } },
  });
  if (!account) throw new HttpError(409, "Connect or reconnect Google Calendar first.");
  if (writing && account.workspace.emergencyStop) throw new HttpError(409, "Emergency Stop is enabled.");
  let accessToken: string;
  try {
    accessToken = await tokenProvider.getAccessToken(accountId);
  } catch {
    throw new HttpError(409, "Google Calendar access expired. Reconnect the account.");
  }
  return { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" };
}

async function calendarRequest(url: string, options: RequestInit) {
  let response: Response;
  try {
    response = await fetch(url, { ...options, cache: "no-store", signal: AbortSignal.timeout(12_000) });
  } catch {
    throw new HttpError(502, "Google Calendar did not respond. Refresh upcoming events before trying again.");
  }
  if (response.status === 401) throw new HttpError(409, "Reconnect your Google Calendar account.");
  if (response.status === 403) throw new HttpError(502, "Google Calendar denied access. Check that the Calendar API is enabled and event permission was granted.");
  return response;
}

export const GET = handle(async (request) => {
  const accountId = new URL(request.url).searchParams.get("accountId");
  const headers = await calendarHeaders(accountId);
  const query = new URLSearchParams({
    timeMin: new Date().toISOString(), maxResults: "10", singleEvents: "true", orderBy: "startTime",
    fields: "items(id,summary,start,end)",
  });
  const response = await calendarRequest(`${EventsURL}?${query}`, { headers });
  if (!response.ok) throw new HttpError(502, "Could not load upcoming Google Calendar events.");
  const { items } = List.parse(await response.json());
  return json({ events: items ?? [] });
});

export const POST = handle(async (request) => {
  const config = googleOAuthConfig();
  if (!config || request.headers.get("origin") !== config.callback.origin) {
    throw new HttpError(403, "Open Orbit at its configured app address.");
  }
  const { accountId, eventId, title, start, end, notifyAtStart } = await body(request, EventInput);
  const headers = await calendarHeaders(accountId, true);
  const reminder = notifyAtStart ? { reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 0 }] } } : {};
  const response = await calendarRequest(EventsURL, {
    method: "POST",
    headers,
    body: JSON.stringify({ id: eventId, summary: title, start: { dateTime: start }, end: { dateTime: end }, ...reminder }),
  });
  if (response.status === 409) {
    const existing = await calendarRequest(`${EventsURL}/${eventId}`, { headers });
    if (existing.ok) {
      const event = Event.parse(await existing.json());
      if (event.summary === title && Date.parse(event.start.dateTime ?? "") === Date.parse(start) &&
          Date.parse(event.end.dateTime ?? "") === Date.parse(end)) return json({ event });
    }
  }
  if (!response.ok) throw new HttpError(502, "Google Calendar did not confirm the event. Refresh upcoming events before trying again.");
  return json({ event: Event.parse(await response.json()) }, 201);
});
