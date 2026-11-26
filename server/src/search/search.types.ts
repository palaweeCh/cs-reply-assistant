import type { SourceType } from "@cs/shared";

/** One chunk returned by a search, with the document it belongs to. */
export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  sourceRef: string;
  sourceType: SourceType;
  title: string;
  orderId: string | null;
  content: string;
  score: number;
}

export interface ChunkRow {
  chunk_id: string;
  document_id: string;
  source_ref: string;
  source_type: SourceType;
  title: string;
  order_id: string | null;
  content: string;
  score: number;
}

export function toRetrievedChunk(row: ChunkRow): RetrievedChunk {
  return {
    chunkId: row.chunk_id,
    documentId: row.document_id,
    sourceRef: row.source_ref,
    sourceType: row.source_type,
    title: row.title,
    orderId: row.order_id,
    content: row.content,
    score: Number(row.score),
  };
}
