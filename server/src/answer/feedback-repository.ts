import type { Queryable } from "../db/pool.js";

/** Saves a rating for a logged question; rating again overwrites. */
export async function upsertFeedback(
  queryable: Queryable,
  queryLogId: string,
  rating: 1 | -1,
  comment: string | null,
): Promise<void> {
  await queryable.query(
    `INSERT INTO feedback (query_log_id, rating, comment) VALUES ($1, $2, $3)
     ON CONFLICT (query_log_id) DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, updated_at = now()`,
    [queryLogId, rating, comment],
  );
}

/** Share of positive ratings, or null when nobody has rated yet. */
export async function findPositiveFeedbackRate(queryable: Queryable): Promise<number | null> {
  const { rows } = await queryable.query<{ total: number; positive: number }>(
    "SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE rating = 1) AS positive FROM feedback",
  );
  const row = rows[0];
  if (!row || row.total === 0) return null;
  return row.positive / row.total;
}
