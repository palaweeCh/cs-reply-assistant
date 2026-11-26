import { parseArgs } from "node:util";
import { createAppContext } from "../app-context.js";
import { countCandidatesByStatus } from "../chats/candidate-repository.js";
import { loadConfigFromProcess } from "../config/load-env.js";
import { getIndexVersion } from "../db/app-state.js";
import { createPool } from "../db/pool.js";
import { countChunks, countDocumentsByType } from "../documents/document-repository.js";
import { createLocalEmbedderRegistry } from "../embeddings/registry.js";
import { runSeed } from "../ingest/seed.js";
import { createLlmModels } from "../llm/llm-provider.js";
import { runWarmCache } from "./warm-cache-cli.js";

const { values: flags } = parseArgs({
  options: { "warm-cache": { type: "boolean", default: false }, force: { type: "boolean", default: false } },
});
const startedAt = Date.now();
const config = loadConfigFromProcess();
const pool = createPool(config.databaseUrl);
const log = (message: string) => console.log(`[seed] ${message}`);

try {
  const registry = createLocalEmbedderRegistry(config.modelCacheDir);
  await runSeed({
    pool,
    dataDir: config.dataDir,
    embedders: config.embeddersToIndex.map((name) => registry.get(name)),
    chatSummarizer: createLlmModels(config).chatSummarizer,
    log,
  });
  log(`documents by type: ${JSON.stringify(await countDocumentsByType(pool))}`);
  log(`chunks: ${await countChunks(pool)}`);
  log(`candidates by status: ${JSON.stringify(await countCandidatesByStatus(pool))}`);
  log(`index version: ${await getIndexVersion(pool)}`);
  log(`done in ${((Date.now() - startedAt) / 1000).toFixed(1)} s`);
  if (flags["warm-cache"]) {
    const context = await createAppContext(config, { pool, embedders: registry });
    await runWarmCache(context, flags.force === true, (message) => console.log(`[warm-cache] ${message}`));
  }
} finally {
  await pool.end();
}
