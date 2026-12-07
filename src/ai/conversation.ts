import type { AIMessage, AIProvider } from "./provider";

export function isAutomationRequest(message: string) {
  return /^(?:please\s+)?(?:automate\b|set up an automation\b|create an automation\b|follow[- ]?up (?:with|to)\b|send\b.*\bevery\b|remind me\b.*\bevery\b)/i.test(message.trim());
}
export function assistantGuide(message: string) {
  if (/whatsapp|instagram/i.test(message)) return "Open Automations to schedule a WhatsApp template or an Instagram image post or story. I’ll ask you to review the schedule before it runs.";
  if (/apple calendar|icloud/i.test(message)) return "Tell me what event to schedule and when. Review the Calendar draft, then choose Download for Apple Calendar.";
  if (/what.*(?:can|do)|help/i.test(message)) return "I can save reminders, draft email, prepare Calendar events and help you build repeatable tasks. Tell me what to do and when.";
  if (/^(hey|hello|hi|good (?:morning|evening))[!.\s]*$/i.test(message)) return "Hi! What would you like to get done today?";
  return "Tell me one task you’d like help with and when you want it done. For example, “Remind me to review my notes tomorrow at 7 PM.”";
}
export async function conversationReply(provider: AIProvider, history: AIMessage[], message: string) {
  if (provider.name === "mock") return { text: assistantGuide(message), model: "built-in", inputTokens: 0, outputTokens: 0 };
  return provider.complete({
    system: "You are Orbit, a friendly practical assistant. Answer in the user's language. Help them think and plan. Never claim you sent, scheduled, stored, published or connected anything. Explain which action the user can take in the app when relevant. Do not request access tokens or passwords.",
    messages: history,
    maxTokens: 700,
  });
}
