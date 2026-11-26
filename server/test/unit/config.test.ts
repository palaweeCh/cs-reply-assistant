import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config/env.js";

const BASE = {
  DATABASE_URL: "postgres://postgres@127.0.0.1:54329/cs_dev",
  IP_HASH_SALT: "a-salt-of-sixteen-chars",
};

describe("loadConfig", () => {
  it("applies documented defaults and picks the extractive provider without a key", () => {
    const config = loadConfig({ ...BASE });
    expect(config).toMatchObject({
      port: 4000,
      llmProvider: "extractive",
      embedder: "bge-m3",
      embeddersToIndex: ["e5-small", "bge-m3"],
      searchMode: "hybrid",
      retrievalTopK: 8,
      trustProxy: false,
      corsOrigin: null,
      adminToken: null,
      askLimitPerVisitorPerDay: 20,
      askCachedLimitPerVisitorPerDay: 100,
      askLimitSitePerDay: 100,
      monthlyBudgetUsd: 10,
      burstLimitPerMinute: 60,
      askBurstLimitPerMinute: 10,
    });
  });

  it("defaults to anthropic when a key exists and parses TRUST_PROXY hop counts", () => {
    const config = loadConfig({ ...BASE, ANTHROPIC_API_KEY: "sk-test", TRUST_PROXY: "1", EMBEDDERS_TO_INDEX: "e5-small" });
    expect(config.llmProvider).toBe("anthropic");
    expect(config.trustProxy).toBe(1);
    expect(config.embeddersToIndex).toEqual(["e5-small"]);
  });

  it("lists every invalid variable", () => {
    expect(() => loadConfig({ DATABASE_URL: "", IP_HASH_SALT: "short", EMBEDDER: "gpt" })).toThrow(
      /DATABASE_URL[\s\S]*EMBEDDER[\s\S]*IP_HASH_SALT/,
    );
    expect(() => loadConfig({ ...BASE, LLM_PROVIDER: "anthropic" })).toThrow(/needs ANTHROPIC_API_KEY/);
  });
});
