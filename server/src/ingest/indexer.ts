import { createHash } from "node:crypto";
import type { SourceType } from "@cs/shared";
import { bumpIndexVersion } from "../db/app-state.js";
import type { Pool, Queryable } from "../db/pool.js";
import { withTransaction } from "../db/transaction.js";
import {
  deleteChunksOfDocument,
  deleteDocumentsNotIn,
  insertChunkEmbeddings,
  insertChunks,
  listDocumentHashes,
  listSourceRefsMissingEmbedding,
  upsertDocument,
  type DocumentInput,
} from "../documents/document-repository.js";
import type { Embedder, EmbedderName } from "../embeddings/embedder.js";
import { toSearchTokens } from "../search/tokenizer.js";
import { chunkDocument } from "./chunker.js";
import type { SourceDocument } from "./source-document.js";

/** Bump when chunking or tokenizing changes, so every document is re-indexed once. */
const INDEX_FORMAT_VERSION = "2";

export interface PreparedChunk {
  content: string;
  searchTokens: string;
  vectors: Map<EmbedderName, number[]>;
}

/** A document chunked, tokenized and embedded, ready to write without further slow work. */
export interface PreparedDocument {
  document: DocumentInput;
  chunks: PreparedChunk[];
}

export interface SyncResult {
  sourceType: SourceType;
  total: number;
  indexed: number;
  removed: number;
  chunks: number;
}

export function contentHashOf(document: SourceDocument): string {
  return createHash("sha256")
    .update(`${INDEX_FORMAT_VERSION}\n${document.orderId ?? ""}\n${document.title}\n${document.content}`)
    .digest("hex");
}

/** Chunks and embeds a document with every given embedder. No database access. */
export async function prepareDocument(source: SourceDocument, embedders: Embedder[]): Promise<PreparedDocument> {
  const contents = chunkDocument(source.title, source.content);
  const vectorsByEmbedder = await Promise.all(
    embedders.map(async (embedder) => [embedder.name, await embedder.embedPassages(contents)] as const),
  );
  return {
    document: { ...source, contentHash: contentHashOf(source) },
    chunks: contents.map((content, index) => ({
      content,
      searchTokens: toSearchTokens(content),
      vectors: new Map(
        vectorsByEmbedder.flatMap(([name, vectors]) => {
          const vector = vectors[index];
          return vector ? [[name, vector] as const] : [];
        }),
      ),
    })),
  };
}

/** Upserts the document and replaces its chunks and embeddings. Run inside the caller's transaction. */
export async function writePreparedDocument(transaction: Queryable, prepared: PreparedDocument): Promise<void> {
  const documentId = await upsertDocument(transaction, prepared.document);
  await deleteChunksOfDocument(transaction, documentId);
  const chunkIds = await insertChunks(transaction, documentId, prepared.document.orderId, prepared.chunks);
  await insertChunkEmbeddings(
    transaction,
    prepared.chunks.flatMap((chunk, index) => {
      const chunkId = chunkIds[index];
      if (!chunkId) return [];
      return [...chunk.vectors].map(([embedder, vector]) => ({ chunkId, embedder, vector }));
    }),
  );
}

/**
 * Makes the stored documents of one source type equal `sources`: new or changed documents (by
 * content hash, or missing an embedder's vectors) are re-indexed, vanished ones deleted, and the
 * index version bumped when anything changed, all in one transaction.
 */
export async function syncDocuments(
  pool: Pool,
  embedders: Embedder[],
  sourceType: SourceType,
  sources: SourceDocument[],
): Promise<SyncResult> {
  const wrongType = sources.find((source) => source.sourceType !== sourceType);
  if (wrongType) throw new Error(`${wrongType.sourceRef} is not a ${sourceType} document`);

  const storedHashes = await listDocumentHashes(pool, sourceType);
  const missingVectors = await listRefsMissingAnyEmbedding(pool, embedders);
  const changed = sources.filter(
    (source) => storedHashes.get(source.sourceRef) !== contentHashOf(source) || missingVectors.has(source.sourceRef),
  );
  const prepared: PreparedDocument[] = [];
  for (const source of changed) prepared.push(await prepareDocument(source, embedders));

  const removed = await withTransaction(pool, async (transaction) => {
    for (const document of prepared) await writePreparedDocument(transaction, document);
    const removedCount = await deleteDocumentsNotIn(
      transaction,
      sourceType,
      sources.map((source) => source.sourceRef),
    );
    if (prepared.length > 0 || removedCount > 0) await bumpIndexVersion(transaction);
    return removedCount;
  });

  return {
    sourceType,
    total: sources.length,
    indexed: prepared.length,
    removed,
    chunks: prepared.reduce((sum, document) => sum + document.chunks.length, 0),
  };
}

async function listRefsMissingAnyEmbedding(pool: Pool, embedders: Embedder[]): Promise<Set<string>> {
  const missing = new Set<string>();
  for (const embedder of embedders) {
    for (const ref of await listSourceRefsMissingEmbedding(pool, embedder.name)) missing.add(ref);
  }
  return missing;
}
