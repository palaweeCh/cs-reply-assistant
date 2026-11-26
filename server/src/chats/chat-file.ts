import { z } from "zod";
import { SALES_CHANNELS } from "../orders/order.types.js";

const MessageSchema = z.object({
  from: z.enum(["customer", "agent"]),
  text: z.string(),
  at: z.string(),
});

/**
 * One chat of data/chats/chats.json as the application reads it. Unknown keys, including every
 * `_`-prefixed ground-truth field, are stripped here and never reach the app.
 */
export const ChatFileEntrySchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  channel: z.enum(SALES_CHANNELS),
  started_at: z.string(),
  customer: z.object({ name: z.string(), role: z.string().optional() }),
  messages: z.array(MessageSchema).min(1),
});

export type ChatFileEntry = z.infer<typeof ChatFileEntrySchema>;
export const ChatFileSchema = z.array(ChatFileEntrySchema);
