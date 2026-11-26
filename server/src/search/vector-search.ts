import { EMBEDDER_NAMES, EMBEDDER_SPECS, type EmbedderName } from "../embeddings/embedder.js";
import type { Pool, Queryable } from "../db/pool.js";
import { withTransaction } from "../db/transaction.js";
import { SCOPE_CONDITION, SEARCHABLE_SOURCE_CONDITION, scopeParam, type SearchScope } from "./scope.js";
import { toRetrievedChunk, type ChunkRow, type RetrievedChunk } from "./search.types.js";

/**
 * One statement per embedder. The embedder name and dimension are literals from EMBEDDER_SPECS
 * (never user input) because the partial HNSW index is only used when the query repeats its
 * exact predicate and cast (see migration 001).
 */
const NEAREST_CHUNKS_SQL = Object.fromEntries(
  EMBEDDER_NAMES.map((name) => {
    const vectorType = `vector(${EMBEDDER_SPECS[name].dimensions})`;
    const sql = `SELECT c.id AS chunk_id, d.id AS document_id, d.source_ref, d.source_type, d.title, c.order_id,
            c.content, 1 - ((e.embedding::${vectorType}) <=> $2::${vectorType}) AS score
       FROM chunk_embeddings e
       JOIN chunks c ON c.id = e.chunk_id
       JOIN documents d ON d.id = c.document_id
      WHERE e.embedder = '${name}'
        AND ${SCOPE_CONDITION}
        AND ${SEARCHABLE_SOURCE_CONDITION}
      ORDER BY (e.embedding::${vectorType}) <=> $2::${vectorType}
      LIMIT $3`;
    return [name, sql];
  }),
) as Record<EmbedderName, string>;

/** Cosine nearest chunks for one embedder, inside the order scope. */
export async function searchVector(
  pool: Pool,
  scope: SearchScope,
  embedder: EmbedderName,
  queryVector: number[],
  limit: number,
): Promise<RetrievedChunk[]> {
  return withTransaction(pool, async (transaction) => {
    await enableFilteredIndexScan(transaction);
    const { rows } = await transaction.query<ChunkRow>(NEAREST_CHUNKS_SQL[embedder], [
      scopeParam(scope),
      JSON.stringify(queryVector),
      limit,
    ]);
    return rows.map(toRetrievedChunk);
  });
}

/** Lets the HNSW scan keep going until `limit` rows pass the scope filter (pgvector 0.8). */
async function enableFilteredIndexScan(transaction: Queryable): Promise<void> {
  await transaction.query("SET LOCAL hnsw.iterative_scan = strict_order");
}
