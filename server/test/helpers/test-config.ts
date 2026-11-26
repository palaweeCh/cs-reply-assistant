import { fileURLToPath } from "node:url";
import type { AppConfig } from "../../src/config/env.js";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54329/cs_test";
export const FIXTURE_DATA_DIR = fileURLToPath(new URL("../fixtures/data/", import.meta.url));
export const MODEL_CACHE_DIR = fileURLToPath(new URL("../../../.model-cache/", import.meta.url));
export const TEST_ADMIN_TOKEN = "test-admin-token-0123456789";

/** A complete, explicit config for tests; nothing is read from the ambient environment but the DB URL. */
export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: "test",
    databaseUrl: TEST_DATABASE_URL,
    port: 0,
    logLevel: "silent",
    anthropicApiKey: null,
    llmProvider: "extractive",
    embedder: "e5-small",
    embeddersToIndex: ["e5-small"],
    searchMode: "hybrid",
    retrievalTopK: 8,
    modelCacheDir: MODEL_CACHE_DIR,
    dataDir: FIXTURE_DATA_DIR,
    adminToken: TEST_ADMIN_TOKEN,
    ipHashSalt: "test-salt-0123456789abcdef",
    trustProxy: false,
    corsOrigin: null,
    askLimitPerVisitorPerDay: 20,
    askCachedLimitPerVisitorPerDay: 100,
    askLimitSitePerDay: 300,
    monthlyBudgetUsd: 5,
    // Burst limits are exercised in their own tests; elsewhere they must not interfere.
    burstLimitPerMinute: 10_000,
    askBurstLimitPerMinute: 10_000,
    ...overrides,
  };
}
