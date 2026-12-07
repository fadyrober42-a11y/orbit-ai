import { getVercelOidcTokenSync } from "@vercel/oidc";
import { z } from "zod";
import type { AIMessage, AIProvider, AIResult } from "./provider";
import { reserveGatewayRequest } from "@/lib/gateway-budget";

const models = ["google/gemini-2.5-flash-lite", "openai/gpt-5-nano"];

export class GatewayProviderError extends Error {
  constructor(public readonly status: number) {
    super(`AI Gateway returned HTTP ${status}.`);
  }
}
const responseSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().min(1) }) })).nonempty(),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).optional(),
});

export function gatewayToken() {
  if (process.env.AI_GATEWAY_API_KEY) return process.env.AI_GATEWAY_API_KEY;
  try { return getVercelOidcTokenSync(); } catch { return undefined; }
}

function compactHistory(messages: AIMessage[]) {
  let remaining = 6000;
  const bounded: AIMessage[] = [];
  for (const message of messages.slice(-10).reverse()) {
    const content = message.content.slice(0, Math.min(remaining, 2000));
    if (!content) break;
    remaining -= content.length;
    bounded.unshift({ role: message.role, content });
  }
  return bounded;
}

export class GatewayAIProvider implements AIProvider {
  readonly name = "gemini";
  constructor(private readonly token: string, private readonly actor: string, private readonly guest = false) {}

  async complete({ system, messages, maxTokens }: {
    system: string; messages: AIMessage[]; maxTokens?: number;
  }): Promise<AIResult> {
    for (const [index, model] of models.entries()) {
      await reserveGatewayRequest(this.actor, this.guest);
      const response = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          max_completion_tokens: Math.min(maxTokens ?? 700, 750),
          messages: [{ role: "system", content: system.slice(0, 4000) }, ...compactHistory(messages)],
        }),
        cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000),
      });
      if (!response.ok && [400, 404, 429, 503].includes(response.status) && index < models.length - 1) continue;
      if (!response.ok) throw new GatewayProviderError(response.status);
      const result = responseSchema.parse(await response.json());
      return { text: result.choices[0].message.content, inputTokens: result.usage?.prompt_tokens ?? 0,
        outputTokens: result.usage?.completion_tokens ?? 0, model };
    }
    throw new GatewayProviderError(503);
  }
}
