import type { AnswerSource, AnswerStatus, QueryLogView, RedactionSummary } from "@cs/shared";
import type { Queryable } from "../db/pool.js";

export interface QueryLogInput {
  visitorHash: string;
  orderId: string | null;
  /** Always the redacted question. */
  question: string;
  status: AnswerStatus;
  answer: string;
  sources: AnswerSource[];
  redactions: RedactionSummary[];
  cached: boolean;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  /** From the app clock, so day/month boundaries match the limit checks. */
  createdAt: Date;
  /** The answer-cache key the row's answer belongs to (null when not cacheable). */
  cacheKey: string | null;
  /** The model was billed but its output was unusable. */
  failed: boolean;
}

const INSERT_QUERY_LOG = `
  INSERT INTO query_logs (visitor_hash, order_id, question, status, answer, sources, redactions, cached, model,
                          input_tokens, output_tokens, cost_usd, latency_ms, created_at, cache_key, failed)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`;
// Matches query_logs_cache_hit_per_day_key (migration 003).
const ON_REPEAT_CACHE_HIT = `
  ON CONFLICT (visitor_hash, cache_key, ((created_at AT TIME ZONE INTERVAL '+07:00')::date)) WHERE cached
  DO NOTHING`;

export async function insertQueryLog(queryable: Queryable, log: QueryLogInput): Promise<string> {
  const id = await insertRow(queryable, log, "");
  if (id === null) throw new Error("query log insert returned no row");
  return id;
}

/**
 * Logs a cache hit and returns its id, or, when the same visitor's hit on the same answer was
 * logged first today (a simultaneous repeat), returns that row's id instead.
 */
export async function insertCacheHitLog(
  queryable: Queryable,
  log: QueryLogInput & { cacheKey: string },
  dayStart: Date,
): Promise<string> {
  const id =
    (await insertRow(queryable, { ...log, cached: true }, ON_REPEAT_CACHE_HIT)) ??
    (await findQueryLogIdForAnswer(queryable, log.visitorHash, log.cacheKey, dayStart));
  if (id === null) throw new Error("cache hit log neither inserted nor found");
  return id;
}

async function insertRow(queryable: Queryable, log: QueryLogInput, onConflict: string): Promise<string | null> {
  const { rows } = await queryable.query<{ id: string }>(
    `${INSERT_QUERY_LOG} ${onConflict} RETURNING id`,
    [
      log.visitorHash,
      log.orderId,
      log.question,
      log.status,
      log.answer,
      JSON.stringify(log.sources),
      JSON.stringify(log.redactions),
      log.cached,
      log.model,
      log.inputTokens,
      log.outputTokens,
      log.costUsd,
      log.latencyMs,
      log.createdAt,
      log.cacheKey,
      log.failed,
    ],
  );
  return rows[0]?.id ?? null;
}

/**
 * The visitor's earliest row since `since` for the same cached answer, or null
 * (query_logs_visitor_cache_key_idx). A repeat cache hit reuses it instead of logging again.
 */
export async function findQueryLogIdForAnswer(
  queryable: Queryable,
  visitorHash: string,
  cacheKey: string,
  since: Date,
): Promise<string | null> {
  const { rows } = await queryable.query<{ id: string }>(
    `SELECT id FROM query_logs
      WHERE visitor_hash = $1 AND cache_key = $2 AND created_at >= $3 AND NOT failed
      ORDER BY created_at
      LIMIT 1`,
    [visitorHash, cacheKey, since],
  );
  return rows[0]?.id ?? null;
}

/** The visitor who asked a logged question, or null when the id does not exist. */
export async function findQueryLogVisitor(queryable: Queryable, queryLogId: string): Promise<string | null> {
  const { rows } = await queryable.query<{ visitor_hash: string }>("SELECT visitor_hash FROM query_logs WHERE id = $1", [
    queryLogId,
  ]);
  return rows[0]?.visitor_hash ?? null;
}

interface QueryLogViewRow {
  id: string;
  order_id: string | null;
  question: string;
  status: AnswerStatus;
  cached: boolean;
  model: string;
  latency_ms: number;
  cost_usd: number;
  feedback: 1 | -1 | null;
  created_at: Date;
}

/** One page of logged questions, newest first, with the asker's rating if any. */
export async function listQueryLogs(queryable: Queryable, page: { limit: number; offset: number }): Promise<QueryLogView[]> {
  const { rows } = await queryable.query<QueryLogViewRow>(
    `SELECT q.id, q.order_id, q.question, q.status, q.cached, q.model, q.latency_ms, q.cost_usd, q.created_at,
            f.rating AS feedback
       FROM query_logs q
       LEFT JOIN feedback f ON f.query_log_id = q.id
      ORDER BY q.created_at DESC, q.id
      LIMIT $1 OFFSET $2`,
    [page.limit, page.offset],
  );
  return rows.map((row) => ({ ...row, created_at: row.created_at.toISOString() }));
}

export async function countQueryLogs(queryable: Queryable): Promise<number> {
  const { rows } = await queryable.query<{ count: number }>("SELECT COUNT(*) AS count FROM query_logs");
  return rows[0]?.count ?? 0;
}

export interface QueryLogTotals {
  total: number;
  since: number;
  notFound: number;
}

/**
 * Question counts for the admin dashboard: all time, since `since`, and not_found answers. Failed
 * calls (rows that only carry a billed cost) are not answers and are left out.
 */
export async function summarizeQueryLogs(queryable: Queryable, since: Date): Promise<QueryLogTotals> {
  const { rows } = await queryable.query<{ total: number; since: number; not_found: number }>(
    `SELECT COUNT(*) AS total,
            COUNT(*) FILTER (WHERE created_at >= $1) AS since,
            COUNT(*) FILTER (WHERE status = 'not_found') AS not_found
       FROM query_logs
      WHERE NOT failed`,
    [since],
  );
  const row = rows[0];
  return { total: row?.total ?? 0, since: row?.since ?? 0, notFound: row?.not_found ?? 0 };
}
