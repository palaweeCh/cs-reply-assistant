import { createHash } from "node:crypto";
import { EMBEDDER_SPECS, type Embedder, type EmbedderName } from "../../src/embeddings/embedder.js";
import { tokenize } from "../../src/search/tokenizer.js";

/**
 * Deterministic stand-in for a real model: a hashed bag of search tokens, L2-normalized.
 * Cosine similarity then tracks token overlap, which is enough for scoping and ranking tests.
 */
export function createFakeEmbedder(name: EmbedderName = "e5-small"): Embedder {
  const dimensions = EMBEDDER_SPECS[name].dimensions;
  const vectorOf = (text: string): number[] => {
    const vector = new Array<number>(dimensions).fill(0);
    for (const token of tokenize(text)) {
      const bucket = createHash("sha256").update(token).digest().readUInt32BE(0) % dimensions;
      vector[bucket] = (vector[bucket] ?? 0) + 1;
    }
    const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
    if (norm === 0) {
      vector[0] = 1;
      return vector;
    }
    return vector.map((value) => value / norm);
  };
  return {
    name,
    dimensions,
    embedQuery: async (text) => vectorOf(text),
    embedPassages: async (texts) => texts.map(vectorOf),
  };
}
