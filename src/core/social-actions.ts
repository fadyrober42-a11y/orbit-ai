import { z } from "zod";

const accountId = z.string().min(1).max(80);
const mediaUrl = z.string().url().max(1800).refine((raw) => {
  const url = new URL(raw);
  return url.protocol === "https:" && !url.username && !url.password && !url.port && url.hostname.includes(".");
}, "Use a publicly accessible HTTPS image URL.");

export const WhatsAppAction = z.object({
  type: z.literal("send_whatsapp"), connector: z.literal("whatsapp"), accountId,
  to: z.string().regex(/^\+[1-9]\d{7,14}$/, "Use an international phone number starting with +."),
  template: z.string().regex(/^[a-z0-9_]{1,128}$/, "Use the approved template name."),
  language: z.string().regex(/^[a-z]{2,3}(?:_[A-Z]{2})?$/),
  consent: z.literal(true),
});
export const InstagramAction = z.object({
  type: z.literal("publish_instagram"), connector: z.literal("instagram"), accountId,
  format: z.enum(["post", "story"]), imageUrl: mediaUrl, caption: z.string().max(2200).default(""),
});
export const SocialActionSchema = z.discriminatedUnion("type", [WhatsAppAction, InstagramAction]);
export type SocialAction = z.infer<typeof SocialActionSchema>;
export function isSocialAction<T extends { type: string }>(action: T): action is Extract<T, SocialAction> {
  return action.type === "send_whatsapp" || action.type === "publish_instagram";
}
