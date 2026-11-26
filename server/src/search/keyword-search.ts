import type { Queryable } from "../db/pool.js";
import { SCOPE_CONDITION, SEARCHABLE_SOURCE_CONDITION, scopeParam, type SearchScope } from "./scope.js";
import { toRetrievedChunk, type ChunkRow, type RetrievedChunk } from "./search.types.js";
import { toOrTsQuery } from "./tokenizer.js";

/** Full-text search over segmented Thai tokens (GIN chunks_search_tsv_idx), ranked by ts_rank_cd. */
export async function searchKeyword(
  queryable: Queryable,
  scope: SearchScope,
  tokens: string[],
  limit: number,
): Promise<RetrievedChunk[]> {
  const tsQuery = toOrTsQuery(tokens);
  if (tsQuery === null) return [];
  const { rows } = await queryable.query<ChunkRow>(
    `SELECT c.id AS chunk_id, d.id AS document_id, d.source_ref, d.source_type, d.title, c.order_id,
            c.content, ts_rank_cd(c.search_tsv, query) AS score
       FROM chunks c
       JOIN documents d ON d.id = c.document_id,
            to_tsquery('simple', $2) AS query
      WHERE ${SCOPE_CONDITION}
        AND ${SEARCHABLE_SOURCE_CONDITION}
        AND c.search_tsv @@ query
      ORDER BY score DESC, c.id
      LIMIT $3`,
    [scopeParam(scope), tsQuery, limit],
  );
  return rows.map(toRetrievedChunk);
}
