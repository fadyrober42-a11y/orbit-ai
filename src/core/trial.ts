export const trialDays = 30;
export const monthlyPrice = 10;
const day = 86_400_000;
const rollout = Date.parse("2026-12-07T20:00:00Z");

export function accountTrial(createdAt: Date, now = new Date()) {
  const endsAt = new Date(Math.max(createdAt.getTime(), rollout) + trialDays * day);
  const remaining = endsAt.getTime() - now.getTime();
  return { endsAt, active: remaining > 0, daysLeft: Math.max(0, Math.ceil(remaining / day)) };
}
