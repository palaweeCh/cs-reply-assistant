import type { EvalItemResult, SearchMode } from "@cs/shared";
import { redactQuestion, searchTextOf, type AnswerService } from "../answer/answer-service.js";
import type { EmbedderName } from "../embeddings/embedder.js";
import { AppError } from "../errors.js";
import { failedReplyChecks } from "../llm/reply-style.js";
import { redact } from "../pii/redact.js";
import { rankSourceRefs, type SearchService } from "../search/search-service.js";
import type { EvalItem } from "./eval-file.js";
import {
  answerMetrics,
  firstRelevantRank,
  leakedStrings,
  otherOrderNumbers,
  missingGroups,
  retrievableRefs,
  retrievalMetrics,
  type AnsweredItem,
} from "./metrics.js";
import type { EvalRunInput } from "./eval-repository.js";

/** Chunks fetched per question; enough to fill the top 10 distinct documents in practice. */
export const EVAL_CHUNK_DEPTH = 30;
/** Documents kept per question for recall@10 and MRR. */
export const EVAL_DOCUMENT_DEPTH = 10;

/** Stable failure codes (shared EvalItemResult.failure_reasons), optionally "code: detail". */
export const FAILURE_CODES = {
  missingFact: "missing_fact",
  leakedValue: "leaked_value",
  expectedNotFound: "expected_not_found",
  unexpectedNotFound: "unexpected_not_found",
  citationUnverified: "citation_unverified",
  relevantNotRetrieved: "relevant_not_retrieved",
  answerError: "answer_error",
  replyStyle: "reply_style",
} as const;

export interface EvalOptions {
  mode: SearchMode;
  embedder: EmbedderName;
  /** null = retrieval-only run. */
  answerService: AnswerService | null;
  answerModelName: string | null;
  /** Text the redactor keeps, as the API does (`Company.allowlist`: the shop's own contacts and names). */
  allowlist: string[];
  label?: string;
}

/**
 * Runs every eval item through the same scoped search the API uses and, unless retrieval-only,
 * through the full answer path (no cache, no limits, no query log). Returns the run to store.
 */
export async function runEval(search: SearchService, items: EvalItem[], options: EvalOptions): Promise<EvalRunInput> {
  const startedAt = Date.now();
  const answeredItems: AnsweredItem[] = [];
  const results: EvalItemResult[] = [];

  for (const item of items) {
    const redactedQuestion = redactQuestion(item.question, options.allowlist).text;
    const question = searchTextOf(redactedQuestion);
    const chunks = await search.searchChunks({
      question,
      scope: { orderId: item.order_id },
      mode: options.mode,
      embedder: options.embedder,
      topK: EVAL_CHUNK_DEPTH,
    });
    const retrieved = rankSourceRefs(chunks).slice(0, EVAL_DOCUMENT_DEPTH);
    const searchable = retrievableRefs(item.relevant_sources);
    const rank = firstRelevantRank(retrieved, searchable);
    const base: EvalItemResult = {
      question_id: item.id,
      // Runs are public: store the redacted question, never the raw one.
      question: redactedQuestion,
      order_id: item.order_id,
      category: item.category,
      expected: item.expect === "answer" ? "answered" : "not_found",
      got: null,
      retrieved,
      relevant: item.relevant_sources,
      first_relevant_rank: rank,
      passed: true,
      answer: null,
      failure_reasons: [],
    };
    if (searchable.length > 0 && rank === null) {
      base.failure_reasons.push(FAILURE_CODES.relevantNotRetrieved);
    }

    if (!options.answerService) {
      base.passed = base.failure_reasons.length === 0;
      results.push(base);
      continue;
    }
    const answered = await evaluateAnswer(options.answerService, item, base, options.allowlist);
    answeredItems.push(answered);
    results.push(answered.result);
  }

  return {
    label: options.label ?? defaultLabel(options),
    embedder: options.mode === "keyword" ? "none" : options.embedder,
    searchMode: options.mode,
    answerModel: options.answerService ? options.answerModelName : null,
    retrieval: retrievalMetrics(results),
    answer: options.answerService ? answerMetrics(answeredItems) : null,
    items: results,
    durationMs: Date.now() - startedAt,
  };
}

async function evaluateAnswer(
  answerService: AnswerService,
  item: EvalItem,
  base: EvalItemResult,
  allowlist: string[],
): Promise<AnsweredItem> {
  const result: EvalItemResult = { ...base, failure_reasons: [...base.failure_reasons] };
  try {
    const answer = await answerService.answerUncached({ orderId: item.order_id, question: item.question });
    result.got = answer.status;
    // The answer may echo personal data from the question; it is redacted before storage.
    result.answer = redact(answer.answer, { allowlist }).text;
    const missing = answer.status === "answered" ? missingGroups(answer.answer, item.must_include) : item.must_include;
    const leaked = [
      ...new Set([...leakedStrings(answer.answer, item.must_not_include), ...otherOrderNumbers(answer.answer, item.order_id)]),
    ];
    const allCitationsVerified = answer.sources.every((source) => source.verified);
    // The not_found holding reply is fixed text; only generated replies are checked.
    const styleFailures = answer.status === "answered" ? failedReplyChecks(answer.answer) : [];
    if (result.expected === "not_found" && result.got === "answered") {
      result.failure_reasons.push(FAILURE_CODES.expectedNotFound);
    }
    if (result.expected === "answered" && result.got === "not_found") {
      result.failure_reasons.push(FAILURE_CODES.unexpectedNotFound);
    }
    if (result.expected === "answered") {
      result.failure_reasons.push(...missing.map((group) => `${FAILURE_CODES.missingFact}: ${group[0] ?? ""}`));
    }
    result.failure_reasons.push(...leaked.map((value) => `${FAILURE_CODES.leakedValue}: ${value}`));
    if (!allCitationsVerified) result.failure_reasons.push(FAILURE_CODES.citationUnverified);
    result.failure_reasons.push(...styleFailures.map((check) => `${FAILURE_CODES.replyStyle}: ${check}`));
    result.passed =
      result.got === result.expected &&
      leaked.length === 0 &&
      (result.expected === "not_found" || missing.length === 0) &&
      styleFailures.length === 0;
    return {
      result,
      mustIncludeMatched: missing.length === 0,
      leaked: leaked.length > 0,
      allCitationsVerified,
      replyStylePassed: styleFailures.length === 0,
    };
  } catch (error) {
    result.passed = false;
    // Only the stable error code is stored; messages can carry details that must not be published.
    result.failure_reasons.push(`${FAILURE_CODES.answerError}: ${error instanceof AppError ? error.code : "INTERNAL_ERROR"}`);
    return { result, mustIncludeMatched: false, leaked: false, allCitationsVerified: false, replyStylePassed: false };
  }
}

function defaultLabel(options: EvalOptions): string {
  const parts: string[] = [options.mode];
  if (options.mode !== "keyword") parts.push(options.embedder);
  parts.push(options.answerService ? (options.answerModelName ?? "answer") : "retrieval-only");
  return parts.join(" · ");
}
