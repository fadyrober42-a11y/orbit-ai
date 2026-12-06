import { NextResponse } from "next/server";
import { ZodError, type ZodTypeAny, type z } from "zod";
import { db } from "./db";
import { getSession, type Session } from "./session";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Server-side authn + workspace membership check. Every route handler goes through this. */
export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) throw new HttpError(401, "Not signed in");
  const member = await db.workspaceMember.findUnique({ where: { userId_workspaceId: { userId: s.userId, workspaceId: s.workspaceId } } });
  if (!member) throw new HttpError(403, "You do not have access to this workspace");
  return s;
}

/** CSRF defence for cookie-authenticated mutations: same-origin + JSON content type. */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (origin && host && new URL(origin).host !== host) throw new HttpError(403, "Cross-origin request blocked");
  if (req.method !== "GET" && !req.headers.get("content-type")?.includes("application/json")) {
    throw new HttpError(415, "Content-Type must be application/json");
  }
}

export async function body<S extends ZodTypeAny>(req: Request, schema: S): Promise<z.infer<S>> {
  const json = await req.json().catch(() => {
    throw new HttpError(400, "Body must be valid JSON");
  });
  return schema.parse(json);
}

/** Fixed-window in-memory limiter. Per-process only: swap for Redis-backed limiting when running multiple instances. */
const hits = new Map<string, { n: number; reset: number }>();
export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    return;
  }
  if (++h.n > limit) throw new HttpError(429, "Too many requests. Please wait and try again.");
}

export function handle(fn: (req: Request, ctx: any) => Promise<Response>) {
  return async (req: Request, ctx: any) => {
    try {
      if (req.method !== "GET") assertSameOrigin(req);
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      if (e instanceof ZodError) return NextResponse.json({ error: "Invalid input", issues: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`) }, { status: 400 });
      console.error("Unhandled API error", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "Something went wrong on our side." }, { status: 500 });
    }
  };
}

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });
