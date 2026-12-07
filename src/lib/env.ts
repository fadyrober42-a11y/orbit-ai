import { z } from "zod";

const Env = z.object({
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
  CONNECTOR_MODE: z.enum(["mock", "live"]).default("mock"),
  AI_PROVIDER: z.enum(["mock", "anthropic"]).default("mock"),
  ANTHROPIC_API_KEY: z.string().optional(),
  AI_MODEL: z.string().default("claude-sonnet-5-5"),
  APP_URL: z.string().default("http://localhost:3000"),
  RESEND_API_KEY: z.string().optional(),
  RECOVERY_FROM_EMAIL: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_CLIENT_ID: z.string().optional(),
  MICROSOFT_CLIENT_SECRET: z.string().optional(),
});

let cached: z.infer<typeof Env> | undefined;
export function env() {
  if (!cached) {
    const r = Env.safeParse(process.env);
    if (!r.success) {
      throw new Error("Invalid environment: " + r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") + " — see .env.example");
    }
    cached = r.data;
  }
  return cached;
}
