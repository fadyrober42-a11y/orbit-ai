import Anthropic from "@anthropic-ai/sdk";
import type { AIProvider, AIMessage, AIResult } from "./provider";

export class AnthropicProvider implements AIProvider {
  readonly name = "anthropic";
  private client: Anthropic;
  constructor(apiKey: string, private readonly model: string) {
    this.client = new Anthropic({ apiKey });
  }

  async complete(args: { system: string; messages: AIMessage[]; maxTokens?: number }): Promise<AIResult> {
    const res = await this.client.messages.create({
      model: this.model,
      max_tokens: args.maxTokens ?? 2000,
      system: args.system,
      messages: args.messages,
    });
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    return { text, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens, model: this.model };
  }
}
