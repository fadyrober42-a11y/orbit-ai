import { gatewayToken } from "@/ai/gateway";
import { billingConfig } from "@/lib/billing";
import { schedulerConfigured } from "@/lib/job-scheduler";
import { recoveryMail } from "@/lib/recovery-mail";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
export function GET() {
  const config = env();
  const billing = billingConfig();
  return Response.json({
    assistant: config.AI_PROVIDER === "anthropic" && config.ANTHROPIC_API_KEY ? "model-configured" : gatewayToken() ? "gateway-configured" : "built-in",
    cloudScheduler: schedulerConfigured() ? "configured" : "needs-configuration",
    emailDelivery: recoveryMail() ? "configured" : "needs-configuration",
    checkout: billing ? (billing.sandbox ? "sandbox" : "configured") : "needs-configuration",
  }, { headers: { "Cache-Control": "no-store" } });
}
