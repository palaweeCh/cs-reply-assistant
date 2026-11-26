import type { Queryable } from "../db/pool.js";

/** usage_daily key that holds the whole-site counter (never a sha256 hex string). */
export const SITE_COUNTER_KEY = "site";

/** usage_daily key that counts a visitor's cached answers, separately from fresh questions. */
export function cachedAnswerCounterKey(visitorHash: string): string {
  return `cached:${visitorHash}`;
}

/**
 * Adds one to a daily counter only while it is below `limit`, in one atomic statement.
 * Returns the new count, or null when the counter was already at the limit.
 */
export async function incrementDailyCountBelowLimit(
  queryable: Queryable,
  day: string,
  counterKey: string,
  limit: number,
): Promise<number | null> {
  const { rows } = await queryable.query<{ count: number }>(
    `INSERT INTO usage_daily (day, visitor_hash, count) VALUES ($1, $2, 1)
     ON CONFLICT (day, visitor_hash) DO UPDATE SET count = usage_daily.count + 1
      WHERE usage_daily.count < $3
     RETURNING count`,
    [day, counterKey, limit],
  );
  return rows[0]?.count ?? null;
}

/** Gives back one question (the answer could not be produced). Never goes below zero. */
export async function decrementDailyCount(queryable: Queryable, day: string, counterKey: string): Promise<void> {
  await queryable.query(
    "UPDATE usage_daily SET count = count - 1 WHERE day = $1 AND visitor_hash = $2 AND count > 0",
    [day, counterKey],
  );
}

export async function countQuestionsOnDay(queryable: Queryable, day: string, counterKey: string): Promise<number> {
  const { rows } = await queryable.query<{ count: number }>(
    "SELECT count FROM usage_daily WHERE day = $1 AND visitor_hash = $2",
    [day, counterKey],
  );
  return rows[0]?.count ?? 0;
}

/** LLM spend logged since `since` (uses query_logs_created_at_idx), optionally without one visitor's rows. */
export async function sumCostSince(queryable: Queryable, since: Date, excludedVisitor: string | null = null): Promise<number> {
  const { rows } = await queryable.query<{ total: number | null }>(
    "SELECT SUM(cost_usd) AS total FROM query_logs WHERE created_at >= $1 AND visitor_hash IS DISTINCT FROM $2",
    [since, excludedVisitor],
  );
  return rows[0]?.total ?? 0;
}

// Serializes budget checks site-wide so two answers cannot both pass a nearly spent budget.
const BUDGET_LOCK_ID = 727_002;

/** Takes the budget lock until the caller's transaction ends. */
export async function lockBudget(transaction: Queryable): Promise<void> {
  await transaction.query("SELECT pg_advisory_xact_lock($1)", [BUDGET_LOCK_ID]);
}

export async function insertBudgetHold(queryable: Queryable, amountUsd: number, createdAt: Date): Promise<string> {
  const { rows } = await queryable.query<{ id: string }>(
    "INSERT INTO budget_holds (amount_usd, created_at) VALUES ($1, $2) RETURNING id",
    [amountUsd, createdAt],
  );
  const row = rows[0];
  if (!row) throw new Error("budget hold insert returned no row");
  return row.id;
}

export async function deleteBudgetHold(queryable: Queryable, holdId: string): Promise<void> {
  await queryable.query("DELETE FROM budget_holds WHERE id = $1", [holdId]);
}

/** Estimated spend of answers still in progress (holds newer than `since`, budget_holds_created_at_idx). */
export async function sumBudgetHoldsSince(queryable: Queryable, since: Date): Promise<number> {
  const { rows } = await queryable.query<{ total: number | null }>(
    "SELECT SUM(amount_usd) AS total FROM budget_holds WHERE created_at >= $1",
    [since],
  );
  return rows[0]?.total ?? 0;
}
