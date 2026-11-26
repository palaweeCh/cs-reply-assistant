import { describe, expect, it } from "vitest";
import { NO_TOKEN_USAGE } from "../../src/llm/llm.types.js";
import { MODEL_PRICES, costUsd, estimatedAnswerCostUsd, roundUsd } from "../../src/usage/cost.js";

describe("costUsd", () => {
  it("prices Sonnet 5.5 input, output and cache tokens", () => {
    const usage = { inputTokens: 1000, outputTokens: 200, cacheReadInputTokens: 3000, cacheCreationInputTokens: 0 };
    // 1000×$2 + 200×$10 + 3000×$0.20 per million = $0.0046
    expect(costUsd(usage, "claude-sonnet-5-5")).toBe(0.0046);
  });

  it("prices Haiku 5.5 and cache writes", () => {
    const usage = { inputTokens: 2000, outputTokens: 400, cacheReadInputTokens: 0, cacheCreationInputTokens: 1000 };
    // 2000×$0.10 + 400×$0.50 + 1000×$0.125 per million = $0.000525
    expect(costUsd(usage, "claude-haiku-5-5")).toBe(0.000525);
  });

  it("prices Claude Sonnet 5 (a server-side fallback) like Sonnet 5.5", () => {
    const usage = { inputTokens: 1000, outputTokens: 200, cacheReadInputTokens: 3000, cacheCreationInputTokens: 0 };
    expect(costUsd(usage, "claude-sonnet-5", "claude-sonnet-5-5")).toBe(0.0046);
    expect(costUsd(usage, "claude-sonnet-5")).toBe(0.0046);
    expect(MODEL_PRICES["claude-sonnet-5"]).toEqual({
      inputPerMillion: 2,
      outputPerMillion: 10,
      cacheReadPerMillion: 0.2,
      cacheWritePerMillion: 2.5,
    });
  });

  it("prices a served model missing from the table at the highest rates, whatever was requested", () => {
    const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000, cacheReadInputTokens: 1_000_000, cacheCreationInputTokens: 1_000_000 };
    // $2 + $10 + $0.20 + $2.50: Sonnet's rates, the highest in the table, though Haiku was requested
    expect(costUsd(usage, "claude-haiku-5-5-20261101", "claude-haiku-5-5")).toBe(14.7);
    expect(costUsd(usage, "claude-unknown-7")).toBe(14.7);
  });

  it("charges nothing for the offline extractive model", () => {
    expect(costUsd({ ...NO_TOKEN_USAGE, inputTokens: 5000 }, "extractive")).toBe(0);
  });

  it("rounds to 6 decimals", () => {
    expect(roundUsd(0.0000014999)).toBe(0.000001);
    expect(roundUsd(0.0000015)).toBe(0.000002);
    expect(MODEL_PRICES["claude-sonnet-5-5"]?.cacheReadPerMillion).toBe(0.2);
  });
});

describe("estimatedAnswerCostUsd", () => {
  it("assumes 8000 input and 2000 output tokens, an upper bound for one Sonnet answer", () => {
    // 8000 × $2 + 2000 × $10 per million tokens
    expect(estimatedAnswerCostUsd("claude-sonnet-5-5")).toBe(0.036);
    expect(estimatedAnswerCostUsd("extractive")).toBe(0);
  });
});
