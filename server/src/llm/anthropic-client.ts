import Anthropic from "@anthropic-ai/sdk";
import { AppError } from "../errors.js";
import { ModelTimeoutError, type TokenUsage } from "./llm.types.js";

export const ANSWER_MODEL = "claude-sonnet-5-5";
export const SUMMARY_MODEL = "claude-haiku-5-5";
export const SERVER_SIDE_FALLBACK_BETA = "server-side-fallback-2026-07-01";
const REQUEST_TIMEOUT_MS = 30_000;
// One retry: each retry of a timed-out request may be billed again.
const MAX_RETRIES = 1;

/** The two Messages API calls this server makes; tests inject a fake. */
export interface ClaudeMessagesClient {
  createBetaMessage(params: Anthropic.Beta.MessageCreateParamsNonStreaming): Promise<Anthropic.Beta.BetaMessage>;
  createMessage(params: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message>;
}

export function createClaudeMessagesClient(apiKey: string): ClaudeMessagesClient {
  const client = new Anthropic({ apiKey, timeout: REQUEST_TIMEOUT_MS, maxRetries: MAX_RETRIES });
  return {
    createBetaMessage: (params) => client.beta.messages.create(params),
    createMessage: (params) => client.messages.create(params),
  };
}

/**
 * Maps SDK failures a retry can fix (rate limit, overload, 5xx, network, timeout) to
 * LLM_UNAVAILABLE; a timeout becomes ModelTimeoutError, since the request may have been billed.
 * Anything else (400/401/403/404: a bug or bad key) is rethrown and becomes a 500.
 */
export function toLlmError(error: unknown): unknown {
  if (error instanceof Anthropic.APIConnectionTimeoutError) return new ModelTimeoutError(error);
  if (
    error instanceof Anthropic.RateLimitError ||
    error instanceof Anthropic.InternalServerError ||
    error instanceof Anthropic.APIConnectionError
  ) {
    return new AppError("LLM_UNAVAILABLE", undefined, { cause: error });
  }
  if (error instanceof Anthropic.APIError && (error.status === undefined || error.status >= 500)) {
    return new AppError("LLM_UNAVAILABLE", undefined, { cause: error });
  }
  return error;
}

interface UsageLike {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number | null;
  cache_creation_input_tokens: number | null;
}

export function tokenUsageOf(usage: UsageLike): TokenUsage {
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheReadInputTokens: usage.cache_read_input_tokens ?? 0,
    cacheCreationInputTokens: usage.cache_creation_input_tokens ?? 0,
  };
}

/** The text of the first text block, or null when the response has none. */
export function firstText(content: readonly { type: string }[]): string | null {
  for (const block of content) {
    if (block.type === "text" && "text" in block && typeof block.text === "string") return block.text;
  }
  return null;
}
