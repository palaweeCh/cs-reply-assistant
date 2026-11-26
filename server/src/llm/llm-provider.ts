import type { AppConfig } from "../config/env.js";
import type { TermStatistics } from "../search/term-statistics.js";
import { createClaudeMessagesClient, type ClaudeMessagesClient } from "./anthropic-client.js";
import { createAnthropicAnswerModel } from "./anthropic-answer-model.js";
import { createAnthropicChatSummarizer } from "./anthropic-chat-summarizer.js";
import { createExtractiveAnswerModel } from "./extractive-answer-model.js";
import { createExtractiveChatSummarizer } from "./extractive-chat-summarizer.js";
import type { AnswerModel, ChatSummarizer } from "./llm.types.js";
import { DEFAULT_SHOP_NAME } from "./prompts.js";

export interface LlmModels {
  answerModel: AnswerModel;
  chatSummarizer: ChatSummarizer;
}

export interface LlmModelOptions {
  /** company.json name, for the answer prompt. */
  shopName?: string;
  /** Overrides the SDK client (tests). */
  client?: ClaudeMessagesClient;
  /** Knowledge-wide token statistics for the extractive answer model. */
  termStatistics?: () => Promise<TermStatistics>;
}

/** Picks the answer model and chat summarizer for LLM_PROVIDER. */
export function createLlmModels(config: AppConfig, options: LlmModelOptions = {}): LlmModels {
  const { shopName = DEFAULT_SHOP_NAME, client, termStatistics } = options;
  const extractiveSummarizer = createExtractiveChatSummarizer();
  if (config.llmProvider === "extractive") {
    return { answerModel: createExtractiveAnswerModel({ termStatistics }), chatSummarizer: extractiveSummarizer };
  }
  if (!client && !config.anthropicApiKey) throw new Error("LLM_PROVIDER=anthropic needs ANTHROPIC_API_KEY");
  const claude = client ?? createClaudeMessagesClient(config.anthropicApiKey ?? "");
  return {
    answerModel: createAnthropicAnswerModel(claude, shopName),
    chatSummarizer: createAnthropicChatSummarizer(claude, extractiveSummarizer),
  };
}
