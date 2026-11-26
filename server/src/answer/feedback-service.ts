import type { Pool } from "../db/pool.js";
import { AppError } from "../errors.js";
import { redact } from "../pii/redact.js";
import { upsertFeedback } from "./feedback-repository.js";
import { findQueryLogVisitor } from "./query-log-repository.js";

/**
 * Rates an answer. Only the visitor who asked may rate; anyone else gets NOT_FOUND (no existence
 * leak). Personal data is removed from the comment before it is stored.
 */
export async function rateAnswer(
  pool: Pool,
  queryLogId: string,
  visitorHash: string,
  rating: 1 | -1,
  comment: string | null,
): Promise<void> {
  const owner = await findQueryLogVisitor(pool, queryLogId);
  if (owner === null || owner !== visitorHash) throw new AppError("NOT_FOUND", "ไม่พบคำถามนี้");
  await upsertFeedback(pool, queryLogId, rating, comment === null ? null : redact(comment).text);
}
