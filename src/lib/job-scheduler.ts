import { timingSafeEqual } from "node:crypto";

export function schedulerConfigured() {
  return process.env.ORBIT_SCHEDULER_ENABLED === "true";
}

export function schedulerAuthorized(header: string | null) {
  const secret = process.env.ORBIT_SCHEDULER_SECRET;
  if (!secret || secret.length < 32 || !header) return false;
  const received = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  return received.length === expected.length && timingSafeEqual(received, expected);
}
