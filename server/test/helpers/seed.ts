import type { Pool } from "../../src/db/pool.js";
import type { Embedder } from "../../src/embeddings/embedder.js";
import { runSeed, type SeedResult } from "../../src/ingest/seed.js";
import { createExtractiveChatSummarizer } from "../../src/llm/extractive-chat-summarizer.js";
import { createFakeEmbedder } from "./fake-embedder.js";
import { FIXTURE_DATA_DIR } from "./test-config.js";

/** Runs the real seed over the fixture data with a fake embedder and the extractive summarizer. */
export function seedFixtures(pool: Pool, embedders: Embedder[] = [createFakeEmbedder("e5-small")]): Promise<SeedResult> {
  return runSeed({
    pool,
    dataDir: FIXTURE_DATA_DIR,
    embedders,
    chatSummarizer: createExtractiveChatSummarizer(),
    log: () => {},
  });
}
