import { z } from "zod";

/** One item of data/eval/questions.json (docs/DATA_FORMAT.md › eval). */
export const EvalItemSchema = z.object({
  id: z.string(),
  order_id: z.string().nullable(),
  question: z.string().min(1),
  category: z.string(),
  expect: z.enum(["answer", "not_found"]),
  must_include: z.array(z.array(z.string()).min(1)).default([]),
  must_not_include: z.array(z.string()).default([]),
  relevant_sources: z.array(z.string()).default([]),
});

export type EvalItem = z.infer<typeof EvalItemSchema>;
export const EvalFileSchema = z.array(EvalItemSchema);
