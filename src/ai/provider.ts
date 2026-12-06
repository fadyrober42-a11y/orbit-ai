export interface AIMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AIResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  model: string;
}

/** Provider-independent interface. The model gets text in and returns text out: no tools that touch the DB or connectors. */
export interface AIProvider {
  readonly name: string;
  complete(args: { system: string; messages: AIMessage[]; maxTokens?: number }): Promise<AIResult>;
}
