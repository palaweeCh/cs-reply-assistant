import type { SearchMode } from "@cs/shared";
import type { Pool } from "../db/pool.js";
import type { EmbedderName } from "../embeddings/embedder.js";
import type { EmbedderRegistry } from "../embeddings/registry.js";
import { searchKeyword } from "./keyword-search.js";
import { reciprocalRankFusion } from "./rrf.js";
import type { SearchScope } from "./scope.js";
import type { RetrievedChunk } from "./search.types.js";
import { normalizeText, tokenize } from "./tokenizer.js";
import { searchVector } from "./vector-search.js";

/** How many candidates each strategy contributes before fusion. */
export const CANDIDATES_PER_STRATEGY = 20;

export interface SearchRequest {
  question: string;
  scope: SearchScope;
  mode: SearchMode;
  embedder: EmbedderName;
  topK: number;
}

export interface SearchService {
  searchChunks(request: SearchRequest): Promise<RetrievedChunk[]>;
}

/** Keyword, vector or hybrid (RRF) retrieval; every path goes through the order scope. */
export function createSearchService(pool: Pool, embedders: EmbedderRegistry): SearchService {
  async function keywordRanking(request: SearchRequest, limit: number): Promise<RetrievedChunk[]> {
    return searchKeyword(pool, request.scope, tokenize(request.question), limit);
  }

  async function vectorRanking(request: SearchRequest, limit: number): Promise<RetrievedChunk[]> {
    const queryVector = await embedders.get(request.embedder).embedQuery(normalizeText(request.question));
    return searchVector(pool, request.scope, request.embedder, queryVector, limit);
  }

  return {
    async searchChunks(request) {
      if (request.mode === "keyword") return keywordRanking(request, request.topK);
      if (request.mode === "vector") return vectorRanking(request, request.topK);

      const limit = Math.max(CANDIDATES_PER_STRATEGY, request.topK);
      const [keyword, vector] = await Promise.all([keywordRanking(request, limit), vectorRanking(request, limit)]);
      const byId = new Map([...vector, ...keyword].map((chunk) => [chunk.chunkId, chunk]));
      const fused = reciprocalRankFusion([keyword.map((chunk) => chunk.chunkId), vector.map((chunk) => chunk.chunkId)]);
      return fused.slice(0, request.topK).flatMap((entry) => {
        const chunk = byId.get(entry.id);
        return chunk ? [{ ...chunk, score: entry.score }] : [];
      });
    },
  };
}

/** Document-level ranking (source_refs in first-seen order), as used for citations and the eval. */
export function rankSourceRefs(chunks: RetrievedChunk[]): string[] {
  return [...new Set(chunks.map((chunk) => chunk.sourceRef))];
}
