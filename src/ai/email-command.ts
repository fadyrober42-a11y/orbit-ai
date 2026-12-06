import { z } from "zod";

const Email = z.string().email();
const command = /^(?:please\s+)?(?:send|sent)\s+(?:(?:an?\s+)?(?:gmail|email)\s+)?to\s+([^\s]+)\s+(?:say(?:ing)?\s+)?["“]([\s\S]+?)["”]\s*[.!]?$/i;

export function draftEmailCommand(text: string) {
  const match = command.exec(text.trim());
  if (!match) return null;
  const address = Email.safeParse(match[1]);
  const message = match[2]?.trim();
  if (!address.success || !message) return null;
  return { to: address.data, subject: "", message };
}
