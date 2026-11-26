import { z } from "zod";

/**
 * The `_ground_truth` of data/chats/chats.json. Read only by the seed script (to play the human
 * reviewer and to measure redaction); the application never reads it.
 */
const GroundTruthEntrySchema = z.object({
  id: z.string(),
  started_at: z.string(),
  _ground_truth: z.object({
    quality: z.enum(["good", "outdated", "wrong"]),
    topic: z.string().optional(),
    pii: z
      .array(
        z.object({
          type: z.enum(["name", "phone", "national_id", "email", "bank_account", "address"]),
          value: z.string(),
          difficulty: z.enum(["standard", "hard"]).optional(),
        }),
      )
      .default([]),
    leave_pending: z.boolean().optional(),
    /**
     * The details of this one case exactly as written in the chat (order and tracking numbers, case
     * dates, order totals, refund amounts). A summary that keeps any of them is not shared knowledge.
     */
    case_values: z.array(z.string().min(1)).default([]),
    /** Order and tracking numbers in the chat; never personal data, never kept in a summary. */
    order_refs: z.array(z.string().min(1)).default([]),
  }),
});

export const GroundTruthFileSchema = z.array(GroundTruthEntrySchema);
export type GroundTruthEntry = z.infer<typeof GroundTruthEntrySchema>;
