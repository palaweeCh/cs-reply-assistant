import { access } from "node:fs/promises";
import { createAnswerService, type AnswerService } from "./answer/answer-service.js";
import type { AppConfig } from "./config/env.js";
import { createLogger, type Logger } from "./config/logger.js";
import { createPool, type Pool } from "./db/pool.js";
import { createLocalEmbedderRegistry, type EmbedderRegistry } from "./embeddings/registry.js";
import type { AppDeps } from "./http/app-deps.js";
import {
  dataPaths,
  loadCompanyWithAllowlist,
  loadSuggestedQuestions,
  type Company,
  type SuggestedQuestions,
} from "./ingest/data-files.js";
import type { ClaudeMessagesClient } from "./llm/anthropic-client.js";
import { createLlmModels, type LlmModels } from "./llm/llm-provider.js";
import { createSearchService, type SearchService } from "./search/search-service.js";
import { createTermStatisticsProvider } from "./search/term-statistics.js";
import type { QuotaLimits } from "./usage/quota-service.js";

export interface AppContext {
  config: AppConfig;
  logger: Logger;
  pool: Pool;
  embedders: EmbedderRegistry;
  llm: LlmModels;
  search: SearchService;
  answerService: AnswerService;
  appDeps: AppDeps;
}

/** Test and script seams; production uses the defaults. */
export interface AppContextOverrides {
  logger?: Logger;
  pool?: Pool;
  embedders?: EmbedderRegistry;
  claudeClient?: ClaudeMessagesClient;
  clock?: () => Date;
  company?: Company | null;
  suggestedQuestions?: SuggestedQuestions;
}

/** The composition root: builds every long-lived dependency from the validated config. */
export async function createAppContext(config: AppConfig, overrides: AppContextOverrides = {}): Promise<AppContext> {
  const logger = overrides.logger ?? createLogger(config.logLevel);
  const pool = overrides.pool ?? createPool(config.databaseUrl);
  const embedders = overrides.embedders ?? createLocalEmbedderRegistry(config.modelCacheDir);
  const search = createSearchService(pool, embedders);
  const clock = overrides.clock ?? (() => new Date());
  const paths = dataPaths(config.dataDir);
  const company =
    overrides.company !== undefined
      ? overrides.company
      : await loadOptional(paths.company, () => loadCompanyWithAllowlist(config.dataDir), logger);
  const llm = createLlmModels(config, {
    shopName: company?.name,
    client: overrides.claudeClient,
    termStatistics: createTermStatisticsProvider(pool),
  });
  const suggestedQuestions =
    overrides.suggestedQuestions ?? (await loadOptional(paths.suggestedQuestions, loadSuggestedQuestions, logger)) ?? {};
  const limits: QuotaLimits = {
    perVisitorPerDay: config.askLimitPerVisitorPerDay,
    cachedPerVisitorPerDay: config.askCachedLimitPerVisitorPerDay,
    sitePerDay: config.askLimitSitePerDay,
    monthlyBudgetUsd: config.monthlyBudgetUsd,
  };
  const answerService = createAnswerService({
    pool,
    search,
    answerModel: llm.answerModel,
    company,
    retrieval: { mode: config.searchMode, embedder: config.embedder, topK: config.retrievalTopK },
    limits,
    clock,
  });
  const appDeps: AppDeps = {
    config,
    pool,
    logger,
    answerService,
    indexEmbedders: () => config.embeddersToIndex.map((name) => embedders.get(name)),
    company,
    suggestedQuestions,
    limits,
    clock,
  };
  return { config, logger, pool, embedders, llm, search, answerService, appDeps };
}

/** Loads an optional data file; a missing file is logged and yields null. */
async function loadOptional<T>(filePath: string, load: (path: string) => Promise<T>, logger: Logger): Promise<T | null> {
  try {
    await access(filePath);
  } catch {
    logger.warn({ filePath }, "data file not found; using defaults");
    return null;
  }
  return load(filePath);
}
