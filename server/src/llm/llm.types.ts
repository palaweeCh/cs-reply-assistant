import type { AnswerStatus, ChatMessageView } from "@cs/shared";
import { AppError } from "../errors.js";

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadInputTokens: number;
  cacheCreationInputTokens: number;
}

export const NO_TOKEN_USAGE: TokenUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadInputTokens: 0,
  cacheCreationInputTokens: 0,
};

/** One numbered source in the answer context, e.g. id "S3". */
export interface ContextSource {
  id: string;
  sourceRef: string;
  title: string;
  text: string;
}

export interface AnswerInput {
  /** The redacted question, placeholders kept: what a language model reads. */
  question: string;
  /** The same question as searched and scored (searchTextOf): placeholders removed. */
  searchText: string;
  sources: ContextSource[];
}

export interface Citation {
  sourceId: string;
  quote: string;
}

export interface GeneratedAnswer {
  status: AnswerStatus;
  answer: string;
  citations: Citation[];
  /** The model that produced the answer (may be a server-side fallback model). */
  model: string;
  usage: TokenUsage;
  /** The model declined the request; the result is not cached. */
  refused: boolean;
}

/** Writes an answer grounded only in the given sources, or reports not_found. */
export interface AnswerModel {
  readonly name: string;
  generate(input: AnswerInput): Promise<GeneratedAnswer>;
}

export interface QaSummary {
  question: string;
  answer: string;
  model: string;
  usage: TokenUsage;
}

/** Turns a redacted support conversation into one reusable question and answer. */
export interface ChatSummarizer {
  readonly name: string;
  summarize(transcript: ChatMessageView[]): Promise<QaSummary>;
}

/**
 * The request timed out after it was sent: the model may have run and been billed, and its usage
 * is unknown. Treated as billed at the estimated cost; the visitor gets 503 LLM_UNAVAILABLE.
 */
export class ModelTimeoutError extends AppError {
  constructor(cause: unknown) {
    super("LLM_UNAVAILABLE", undefined, { cause });
    this.name = "ModelTimeoutError";
  }
}

/**
 * The model was reached and billed, but its output could not be used. Carries the usage so the
 * cost is still logged; the visitor gets 503 LLM_UNAVAILABLE.
 */
export class BilledModelError extends AppError {
  readonly model: string;
  readonly usage: TokenUsage;

  constructor(model: string, usage: TokenUsage, cause: unknown) {
    super("LLM_UNAVAILABLE", undefined, { cause });
    this.name = "BilledModelError";
    this.model = model;
    this.usage = usage;
  }
}
