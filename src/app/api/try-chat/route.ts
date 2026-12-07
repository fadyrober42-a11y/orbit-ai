import { z } from "zod";
import { conversationReply } from "@/ai/conversation";
import { GatewayAIProvider, gatewayToken } from "@/ai/gateway";
import { GatewayQuotaError } from "@/lib/gateway-budget";
import { body, handle, HttpError, json } from "@/lib/http";

const Input = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(2000) }))
    .min(1).max(10).refine((messages) => messages.at(-1)?.role === "user"),
});

export const POST = handle(async (request) => {
  const token = gatewayToken();
  if (!token) throw new HttpError(503, "Orbit’s AI chat is temporarily unavailable.");
  const { messages } = await body(request, Input);
  const client = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  try {
    const result = await conversationReply(new GatewayAIProvider(token, `guest:${client}`, true), messages, messages.at(-1)!.content);
    return json({ reply: result.text, model: result.model });
  } catch (error) {
    if (error instanceof GatewayQuotaError) throw new HttpError(429, error.message);
    console.warn("Orbit preview AI could not complete a request.", error instanceof Error && /^AI Gateway returned HTTP \d+\.$/.test(error.message) ? error.message : "");
    throw new HttpError(503, "Orbit’s AI provider couldn’t answer just now. Try again shortly.");
  }
});
