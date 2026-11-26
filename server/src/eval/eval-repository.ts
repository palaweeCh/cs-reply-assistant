import type { AnswerMetrics, EvalItemResult, EvalRunDetail, EvalRunSummary, RetrievalMetrics, SearchMode } from "@cs/shared";
import type { Queryable } from "../db/pool.js";

export interface EvalRunInput {
  label: string;
  embedder: string;
  searchMode: SearchMode;
  answerModel: string | null;
  retrieval: RetrievalMetrics;
  answer: AnswerMetrics | null;
  items: EvalItemResult[];
  durationMs: number;
}

/** Answer metrics as stored: runs recorded before the reply-style check have no reply_style_rate. */
type StoredAnswerMetrics = Omit<AnswerMetrics, "reply_style_rate"> & { reply_style_rate?: number | null };

interface EvalRunRow {
  id: string;
  label: string;
  embedder: string;
  search_mode: SearchMode;
  answer_model: string | null;
  question_count: number;
  metrics: { retrieval: RetrievalMetrics; answer: StoredAnswerMetrics | null };
  duration_ms: number;
  created_at: Date;
}

const SUMMARY_COLUMNS = "id, label, embedder, search_mode, answer_model, question_count, metrics, duration_ms, created_at";
/** The admin list shows at most this many runs. */
export const MAX_LISTED_EVAL_RUNS = 50;

function toSummary(row: EvalRunRow): EvalRunSummary {
  return {
    id: row.id,
    label: row.label,
    embedder: row.embedder,
    search_mode: row.search_mode,
    answer_model: row.answer_model,
    question_count: row.question_count,
    retrieval: row.metrics.retrieval,
    answer: row.metrics.answer ? { ...row.metrics.answer, reply_style_rate: row.metrics.answer.reply_style_rate ?? null } : null,
    duration_ms: row.duration_ms,
    created_at: row.created_at.toISOString(),
  };
}

export async function insertEvalRun(queryable: Queryable, run: EvalRunInput): Promise<string> {
  const { rows } = await queryable.query<{ id: string }>(
    `INSERT INTO eval_runs (label, embedder, search_mode, answer_model, question_count, metrics, items, duration_ms)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      run.label,
      run.embedder,
      run.searchMode,
      run.answerModel,
      run.items.length,
      JSON.stringify({ retrieval: run.retrieval, answer: run.answer }),
      JSON.stringify(run.items),
      run.durationMs,
    ],
  );
  const row = rows[0];
  if (!row) throw new Error("eval run insert returned no row");
  return row.id;
}

/** Newest runs first (eval_runs_created_at_idx), without their items. */
export async function listEvalRuns(queryable: Queryable): Promise<EvalRunSummary[]> {
  const { rows } = await queryable.query<EvalRunRow>(
    `SELECT ${SUMMARY_COLUMNS} FROM eval_runs ORDER BY created_at DESC, id LIMIT $1`,
    [MAX_LISTED_EVAL_RUNS],
  );
  return rows.map(toSummary);
}

export async function findEvalRun(queryable: Queryable, runId: string): Promise<EvalRunDetail | null> {
  const { rows } = await queryable.query<EvalRunRow & { items: EvalItemResult[] }>(
    `SELECT ${SUMMARY_COLUMNS}, items FROM eval_runs WHERE id = $1`,
    [runId],
  );
  const row = rows[0];
  return row ? { ...toSummary(row), items: row.items } : null;
}
