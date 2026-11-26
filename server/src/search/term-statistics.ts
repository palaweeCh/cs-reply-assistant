import { getIndexVersion } from "../db/app-state.js";
import type { Pool, Queryable } from "../db/pool.js";

/**
 * How many searchable documents (policies, FAQ, products, approved chats) contain each search token.
 * Order sections are left out: they are never searched, and one order says nothing about the others.
 */
export interface TermStatistics {
  documentCount: number;
  documentFrequency: ReadonlyMap<string, number>;
}

/**
 * Inverse document frequency, smoothed so every token weighs at least 1: a word in every document
 * (ร้าน, สินค้า) weighs about 1, and a word the knowledge never uses (a topic it does not cover)
 * weighs the most.
 */
export function inverseDocumentFrequency(statistics: TermStatistics, token: string): number {
  const frequency = statistics.documentFrequency.get(token) ?? 0;
  return Math.log((statistics.documentCount + 1) / (frequency + 1)) + 1;
}

export async function loadTermStatistics(queryable: Queryable): Promise<TermStatistics> {
  const { rows } = await queryable.query<{ tokens: string }>(
    `SELECT string_agg(c.search_tokens, ' ') AS tokens
       FROM chunks c
       JOIN documents d ON d.id = c.document_id
      WHERE d.source_type <> 'order'
      GROUP BY d.id`,
  );
  const documentFrequency = new Map<string, number>();
  for (const row of rows) {
    for (const token of new Set(row.tokens.split(" "))) {
      if (token !== "") documentFrequency.set(token, (documentFrequency.get(token) ?? 0) + 1);
    }
  }
  return { documentCount: rows.length, documentFrequency };
}

/** Term statistics loaded once per index version (approving a chat bumps it). */
export function createTermStatisticsProvider(pool: Pool): () => Promise<TermStatistics> {
  let cached: { indexVersion: number; statistics: TermStatistics } | null = null;
  return async () => {
    const indexVersion = await getIndexVersion(pool);
    if (cached?.indexVersion === indexVersion) return cached.statistics;
    const statistics = await loadTermStatistics(pool);
    cached = { indexVersion, statistics };
    return statistics;
  };
}
