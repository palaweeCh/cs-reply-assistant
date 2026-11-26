import type { ChunkView, DocumentSummary, SourceType } from "@cs/shared";
import type { Queryable } from "../db/pool.js";
import type { EmbedderName } from "../embeddings/embedder.js";

/** A knowledge document as written to the `documents` table. */
export interface DocumentInput {
  sourceRef: string;
  sourceType: SourceType;
  orderId: string | null;
  title: string;
  content: string;
  contentHash: string;
}

export interface ChunkInput {
  content: string;
  searchTokens: string;
}

export interface ChunkEmbeddingInput {
  chunkId: string;
  embedder: EmbedderName;
  vector: number[];
}

export interface DocumentFilter {
  sourceType: SourceType | null;
  /** undefined = any order, null = shared documents only (no order), string = that order's sections. */
  orderId: string | null | undefined;
  titleQuery: string | null;
}

interface DocumentSummaryRow {
  id: string;
  source_ref: string;
  source_type: SourceType;
  order_id: string | null;
  title: string;
  chunk_count: number;
  updated_at: Date;
}

const DOCUMENT_SUMMARY_SELECT = `
  SELECT d.id, d.source_ref, d.source_type, d.order_id, d.title, d.updated_at,
         (SELECT COUNT(*) FROM chunks c WHERE c.document_id = d.id) AS chunk_count
    FROM documents d`;

function toDocumentSummary(row: DocumentSummaryRow): DocumentSummary {
  return {
    id: row.id,
    source_ref: row.source_ref,
    source_type: row.source_type,
    order_id: row.order_id,
    title: row.title,
    chunk_count: row.chunk_count,
    updated_at: row.updated_at.toISOString(),
  };
}

/** source_ref → content_hash for every document of one type. */
export async function listDocumentHashes(queryable: Queryable, sourceType: SourceType): Promise<Map<string, string>> {
  const { rows } = await queryable.query<{ source_ref: string; content_hash: string }>(
    "SELECT source_ref, content_hash FROM documents WHERE source_type = $1",
    [sourceType],
  );
  return new Map(rows.map((row) => [row.source_ref, row.content_hash]));
}

/** Documents with at least one chunk that has no vector for `embedder` (e.g. an embedder added later). */
export async function listSourceRefsMissingEmbedding(queryable: Queryable, embedder: EmbedderName): Promise<Set<string>> {
  const { rows } = await queryable.query<{ source_ref: string }>(
    `SELECT DISTINCT d.source_ref
       FROM documents d
       JOIN chunks c ON c.document_id = d.id
      WHERE NOT EXISTS (SELECT 1 FROM chunk_embeddings e WHERE e.chunk_id = c.id AND e.embedder = $1)`,
    [embedder],
  );
  return new Set(rows.map((row) => row.source_ref));
}

/** Inserts or updates a document by source_ref and returns its id. */
export async function upsertDocument(queryable: Queryable, document: DocumentInput): Promise<string> {
  const { rows } = await queryable.query<{ id: string }>(
    `INSERT INTO documents (source_ref, source_type, order_id, title, content, content_hash)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (source_ref) DO UPDATE
        SET source_type = EXCLUDED.source_type, order_id = EXCLUDED.order_id, title = EXCLUDED.title,
            content = EXCLUDED.content, content_hash = EXCLUDED.content_hash, updated_at = now()
     RETURNING id`,
    [document.sourceRef, document.sourceType, document.orderId, document.title, document.content, document.contentHash],
  );
  const row = rows[0];
  if (!row) throw new Error(`upsert of ${document.sourceRef} returned no row`);
  return row.id;
}

/** Removes every chunk of a document (their embeddings cascade). */
export async function deleteChunksOfDocument(queryable: Queryable, documentId: string): Promise<void> {
  await queryable.query("DELETE FROM chunks WHERE document_id = $1", [documentId]);
}

/** Inserts the chunks of a document in order and returns their ids in the same order. */
export async function insertChunks(
  queryable: Queryable,
  documentId: string,
  orderId: string | null,
  chunks: ChunkInput[],
): Promise<string[]> {
  const { rows } = await queryable.query<{ id: string; chunk_index: number }>(
    `INSERT INTO chunks (document_id, order_id, chunk_index, content, search_tokens)
     SELECT $1, $2, input.ordinality - 1, input.content, input.search_tokens
       FROM unnest($3::text[], $4::text[]) WITH ORDINALITY AS input (content, search_tokens, ordinality)
     RETURNING id, chunk_index`,
    [documentId, orderId, chunks.map((chunk) => chunk.content), chunks.map((chunk) => chunk.searchTokens)],
  );
  // RETURNING order is not guaranteed; order by chunk_index explicitly.
  return [...rows].sort((left, right) => left.chunk_index - right.chunk_index).map((row) => row.id);
}

export async function insertChunkEmbeddings(queryable: Queryable, embeddings: ChunkEmbeddingInput[]): Promise<void> {
  if (embeddings.length === 0) return;
  await queryable.query(
    `INSERT INTO chunk_embeddings (chunk_id, embedder, embedding)
     SELECT input.chunk_id, input.embedder, input.embedding::vector
       FROM unnest($1::uuid[], $2::text[], $3::text[]) AS input (chunk_id, embedder, embedding)`,
    [
      embeddings.map((embedding) => embedding.chunkId),
      embeddings.map((embedding) => embedding.embedder),
      embeddings.map((embedding) => JSON.stringify(embedding.vector)),
    ],
  );
}

/** Deletes documents of one type whose source_ref is not in `keepRefs`; returns how many were removed. */
export async function deleteDocumentsNotIn(queryable: Queryable, sourceType: SourceType, keepRefs: string[]): Promise<number> {
  const { rowCount } = await queryable.query(
    "DELETE FROM documents WHERE source_type = $1 AND NOT (source_ref = ANY($2::text[]))",
    [sourceType, keepRefs],
  );
  return rowCount ?? 0;
}

function documentFilterSql(filter: DocumentFilter): { where: string; params: unknown[] } {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (filter.sourceType !== null) {
    params.push(filter.sourceType);
    conditions.push(`d.source_type = $${params.length}`);
  }
  if (filter.orderId === null) {
    conditions.push("d.order_id IS NULL");
  } else if (filter.orderId !== undefined) {
    params.push(filter.orderId);
    conditions.push(`d.order_id = $${params.length}`);
  }
  if (filter.titleQuery !== null) {
    params.push(`%${escapeLikePattern(filter.titleQuery)}%`);
    conditions.push(`d.title ILIKE $${params.length}`);
  }
  return { where: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "", params };
}

/** One page of documents matching the filter, ordered by type then source_ref. */
export async function listDocuments(
  queryable: Queryable,
  filter: DocumentFilter,
  page: { limit: number; offset: number },
): Promise<DocumentSummary[]> {
  const { where, params } = documentFilterSql(filter);
  const { rows } = await queryable.query<DocumentSummaryRow>(
    `${DOCUMENT_SUMMARY_SELECT} ${where}
      ORDER BY d.source_type, d.source_ref
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, page.limit, page.offset],
  );
  return rows.map(toDocumentSummary);
}

export async function countDocuments(queryable: Queryable, filter: DocumentFilter): Promise<number> {
  const { where, params } = documentFilterSql(filter);
  const { rows } = await queryable.query<{ count: number }>(`SELECT COUNT(*) AS count FROM documents d ${where}`, params);
  return rows[0]?.count ?? 0;
}

export async function findDocumentWithContent(
  queryable: Queryable,
  documentId: string,
): Promise<(DocumentSummary & { content: string }) | null> {
  const { rows } = await queryable.query<DocumentSummaryRow & { content: string }>(
    `SELECT d.id, d.source_ref, d.source_type, d.order_id, d.title, d.updated_at, d.content,
            (SELECT COUNT(*) FROM chunks c WHERE c.document_id = d.id) AS chunk_count
       FROM documents d
      WHERE d.id = $1`,
    [documentId],
  );
  const row = rows[0];
  return row ? { ...toDocumentSummary(row), content: row.content } : null;
}

export async function listChunksOfDocument(queryable: Queryable, documentId: string): Promise<ChunkView[]> {
  const { rows } = await queryable.query<ChunkView>(
    "SELECT id, chunk_index, content FROM chunks WHERE document_id = $1 ORDER BY chunk_index",
    [documentId],
  );
  return rows;
}

export async function countDocumentsByType(queryable: Queryable): Promise<Record<SourceType, number>> {
  const { rows } = await queryable.query<{ source_type: SourceType; count: number }>(
    "SELECT source_type, COUNT(*) AS count FROM documents GROUP BY source_type",
  );
  const counts: Record<SourceType, number> = { manual: 0, faq: 0, product: 0, order: 0, chat: 0 };
  for (const row of rows) counts[row.source_type] = row.count;
  return counts;
}

export async function countChunks(queryable: Queryable): Promise<number> {
  const { rows } = await queryable.query<{ count: number }>("SELECT COUNT(*) AS count FROM chunks");
  return rows[0]?.count ?? 0;
}

/** Escapes LIKE wildcards so user text matches literally. */
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}
