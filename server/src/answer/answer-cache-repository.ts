import type { AnswerSource, AnswerStatus } from "@cs/shared";
import type { Queryable } from "../db/pool.js";

/** The part of an answer that is reused on a cache hit. */
export interface CachedAnswer {
  status: AnswerStatus;
  answer: string;
  sources: AnswerSource[];
  model: string;
}

export async function findCachedAnswer(queryable: Queryable, cacheKey: string): Promise<CachedAnswer | null> {
  const { rows } = await queryable.query<{ response: CachedAnswer }>(
    "SELECT response FROM answer_cache WHERE cache_key = $1",
    [cacheKey],
  );
  return rows[0]?.response ?? null;
}

export async function upsertCachedAnswer(
  queryable: Queryable,
  cacheKey: string,
  indexVersion: number,
  answer: CachedAnswer,
): Promise<void> {
  await queryable.query(
    `INSERT INTO answer_cache (cache_key, response, index_version) VALUES ($1, $2, $3)
     ON CONFLICT (cache_key) DO UPDATE SET response = EXCLUDED.response, index_version = EXCLUDED.index_version,
                                           created_at = now()`,
    [cacheKey, answer, indexVersion],
  );
}
