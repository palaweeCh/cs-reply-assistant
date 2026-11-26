import type { TokenUsage } from "../llm/llm.types.js";
import { roundTo } from "../rounding.js";

export interface ModelPrice {
  inputPerMillion: number;
  outputPerMillion: number;
  cacheReadPerMillion: number;
  cacheWritePerMillion: number;
}

/**
 * USD per million tokens for every model this server calls (first-party API rates, prompts under
 * 100K tokens). Cache writes cost 1.25× input; cache reads 0.1× input.
 */
export const MODEL_PRICES: Readonly<Record<string, ModelPrice>> = {
  "claude-sonnet-5-5": { inputPerMillion: 2, outputPerMillion: 10, cacheReadPerMillion: 0.2, cacheWritePerMillion: 2.5 },
  "claude-sonnet-5": { inputPerMillion: 2, outputPerMillion: 10, cacheReadPerMillion: 0.2, cacheWritePerMillion: 2.5 },
  "claude-haiku-5-5": { inputPerMillion: 0.1, outputPerMillion: 0.5, cacheReadPerMillion: 0.01, cacheWritePerMillion: 0.125 },
};

const TOKENS_PER_MILLION = 1_000_000;
const CLAUDE_MODEL_PREFIX = "claude-";
/** query_logs.cost_usd is numeric(12, 6). */
const COST_DECIMALS = 6;

/** The highest rate of each kind in the table: the safe price for a model the table does not know. */
const HIGHEST_PRICE: ModelPrice = {
  inputPerMillion: Math.max(...Object.values(MODEL_PRICES).map((price) => price.inputPerMillion)),
  outputPerMillion: Math.max(...Object.values(MODEL_PRICES).map((price) => price.outputPerMillion)),
  cacheReadPerMillion: Math.max(...Object.values(MODEL_PRICES).map((price) => price.cacheReadPerMillion)),
  cacheWritePerMillion: Math.max(...Object.values(MODEL_PRICES).map((price) => price.cacheWritePerMillion)),
};

/**
 * Cost of one call, priced by the model that served it. A served model missing from the table (a
 * server-side fallback, a new snapshot) is priced at the highest rates, so spend is never
 * undercounted. A call to an unpriced model (the offline extractive provider) costs 0.
 */
export function costUsd(usage: TokenUsage, servedModel: string, requestedModel = servedModel): number {
  const isPaidCall = MODEL_PRICES[requestedModel] !== undefined || servedModel.startsWith(CLAUDE_MODEL_PREFIX);
  const price = MODEL_PRICES[servedModel] ?? (isPaidCall ? HIGHEST_PRICE : null);
  if (!price) return 0;
  const raw =
    (usage.inputTokens * price.inputPerMillion +
      usage.outputTokens * price.outputPerMillion +
      usage.cacheReadInputTokens * price.cacheReadPerMillion +
      usage.cacheCreationInputTokens * price.cacheWritePerMillion) /
    TOKENS_PER_MILLION;
  return roundUsd(raw);
}

/** Rounds a USD amount to the precision stored in query_logs.cost_usd. */
export function roundUsd(amount: number): number {
  return roundTo(amount, COST_DECIMALS);
}

/**
 * Token counts a budget hold assumes for one answer: a large context (order sections plus top
 * chunks) and a full-length reply. Overestimates on purpose; the real cost replaces it.
 */
export const ANSWER_ESTIMATE_TOKENS = { input: 8000, output: 2000 } as const;

/** Upper-bound cost of one answer by `model` (0 for unpriced models such as extractive). */
export function estimatedAnswerCostUsd(model: string): number {
  return costUsd(
    {
      inputTokens: ANSWER_ESTIMATE_TOKENS.input,
      outputTokens: ANSWER_ESTIMATE_TOKENS.output,
      cacheReadInputTokens: 0,
      cacheCreationInputTokens: 0,
    },
    model,
  );
}
