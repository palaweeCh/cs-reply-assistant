import type { Express } from "express";
import { pino } from "pino";
import { createAppContext, type AppContext } from "../../src/app-context.js";
import type { AppConfig } from "../../src/config/env.js";
import type { Pool } from "../../src/db/pool.js";
import { createStaticEmbedderRegistry } from "../../src/embeddings/registry.js";
import { createApp } from "../../src/http/app.js";
import type { ClaudeMessagesClient } from "../../src/llm/anthropic-client.js";
import { createFakeEmbedder } from "./fake-embedder.js";
import { testConfig } from "./test-config.js";

export interface TestApp {
  app: Express;
  context: AppContext;
}

/** The real app over the test database, with a fake embedder and an optional fake Claude client. */
export async function createTestApp(
  pool: Pool,
  options: { config?: Partial<AppConfig>; claudeClient?: ClaudeMessagesClient; clock?: () => Date } = {},
): Promise<TestApp> {
  const context = await createAppContext(testConfig(options.config), {
    pool,
    logger: pino({ level: "silent" }),
    embedders: createStaticEmbedderRegistry([createFakeEmbedder("e5-small")]),
    claudeClient: options.claudeClient,
    clock: options.clock,
  });
  return { app: createApp(context.appDeps), context };
}
