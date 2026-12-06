import { Queue, Worker, type Job } from "bullmq";
import { Redis } from "ioredis";
import { db } from "../lib/db";
import { env } from "../lib/env";
import { runSlot } from "../lib/runner";
import { parseAutomationDefinition } from "../core/automation-schema";
import { idempotencyKey, nextRun } from "../core/schedule";

/**
 * Persistent scheduler. State lives in Postgres (Automation.nextRunAt) and Redis (BullMQ), never in
 * browser timers or process memory, so it survives restarts and runs with every browser closed.
 *
 *   tick (every 30s) -> finds ACTIVE automations whose nextRunAt <= now -> enqueues one "run" job
 *   per (automation, slot) with jobId = idempotency key (BullMQ drops duplicates) -> processor calls runSlot.
 *   Failed jobs retry with exponential backoff; after the last attempt they move to the dead-letter queue.
 */

const connection = new Redis(env().REDIS_URL, { maxRetriesPerRequest: null });
const QUEUE = "orbit-runs";
const runs = new Queue(QUEUE, { connection, defaultJobOptions: { attempts: 3, backoff: { type: "exponential", delay: 30_000 }, removeOnComplete: 1000, removeOnFail: false } });
const dead = new Queue("orbit-dead-letter", { connection });

interface RunJob { workspaceId: string; automationId: string; slot: string }

async function tick() {
  const now = new Date();
  const due = await db.automation.findMany({
    where: { status: "ACTIVE", nextRunAt: { lte: now }, workspace: { emergencyStop: false } },
    take: 200,
  });
  for (const a of due) {
    if (!a.nextRunAt) continue;
    const slot = a.nextRunAt;
    await runs.add("run", { workspaceId: a.workspaceId, automationId: a.id, slot: slot.toISOString() } satisfies RunJob, { jobId: idempotencyKey(a.id, slot) });
    // Advance nextRunAt immediately so the next tick does not re-enqueue this slot. This also
    // implements missed-run catch-up policy: after downtime we run ONCE for the latest due slot,
    // then continue from now, rather than replaying every missed slot at recipients.
    const def = parseAutomationDefinition(a.definition);
    const next = nextRun(def.trigger, now, slot, def.conditions.allowed_hours);
    await db.automation.update({ where: { id: a.id }, data: { nextRunAt: next } });
  }
}

const worker = new Worker<RunJob>(
  QUEUE,
  async (job: Job<RunJob>) => {
    const { workspaceId, automationId, slot } = job.data;
    const outcome = await runSlot(workspaceId, automationId, new Date(slot));
    if (outcome.status === "FAILED" && outcome.retryable) throw new Error(outcome.error); // triggers BullMQ retry w/ backoff
    return outcome.status;
  },
  { connection, concurrency: 5 },
);

worker.on("failed", async (job, err) => {
  if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
    await dead.add("dead", { original: job.data, error: err.message, failedAt: new Date().toISOString() });
    console.error(`[worker] job ${job.id} moved to dead-letter queue: ${err.message}`);
  }
});

async function boot() {
  setInterval(() => tick().catch((e) => console.error("[worker] tick failed", e)), 30_000);
  await tick();
  console.log("[worker] Orbit scheduler running (tick every 30s, connector mode:", env().CONNECTOR_MODE + ")");
}
boot().catch((e) => {
  console.error("[worker] failed to start:", e instanceof Error ? e.message : e);
  process.exit(1);
});

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    await worker.close();
    await connection.quit();
    process.exit(0);
  });
}
