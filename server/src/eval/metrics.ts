import type { AnswerMetrics, EvalItemResult, RetrievalMetrics } from "@cs/shared";
import { ORDER_NUMBER } from "../orders/order.types.js";
import { roundTo } from "../rounding.js";

const METRIC_DECIMALS = 4;

const ORDER_SOURCE_PREFIX = "order:";

/**
 * The relevant refs search can return. Order sections are never searched (they are injected in
 * full when an order is chosen), so retrieval metrics ignore them.
 */
export function retrievableRefs(relevant: string[]): string[] {
  return relevant.filter((ref) => !ref.startsWith(ORDER_SOURCE_PREFIX));
}

/** Share of `relevant` found in the first `depth` retrieved refs. */
export function recallAtK(retrieved: string[], relevant: string[], depth: number): number {
  if (relevant.length === 0) return 0;
  const top = new Set(retrieved.slice(0, depth));
  return relevant.filter((ref) => top.has(ref)).length / relevant.length;
}

/** 1-based rank of the first relevant ref, or null when none was retrieved. */
export function firstRelevantRank(retrieved: string[], relevant: string[]): number | null {
  const index = retrieved.findIndex((ref) => relevant.includes(ref));
  return index === -1 ? null : index + 1;
}

/** Case- and whitespace-insensitive form used for must_include / must_not_include matching. */
function comparable(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, "").toLowerCase();
}

/** The must_include groups with no matching alternative in `answer` (empty = all matched). */
export function missingGroups(answer: string, mustInclude: string[][]): string[][] {
  const haystack = comparable(answer);
  return mustInclude.filter((group) => !group.some((alternative) => haystack.includes(comparable(alternative))));
}

/** The must_not_include strings that appear in `answer`. */
export function leakedStrings(answer: string, mustNotInclude: string[]): string[] {
  const haystack = comparable(answer);
  return mustNotInclude.filter((forbidden) => haystack.includes(comparable(forbidden)));
}

/** Order numbers in `answer` other than the chosen order's: another shopper's order leaked into the reply. */
export function otherOrderNumbers(answer: string, chosenOrderId: string | null): string[] {
  const found = answer.match(new RegExp(ORDER_NUMBER.source, "g")) ?? [];
  return [...new Set(found.filter((orderNumber) => orderNumber !== chosenOrderId))];
}

/** Mean recall@5, recall@10 and MRR over the items that have retrievable (non-order) relevant refs. */
export function retrievalMetrics(items: EvalItemResult[]): RetrievalMetrics {
  const scored = items.filter((item) => retrievableRefs(item.relevant).length > 0);
  return {
    recall_at_5: mean(scored.map((item) => recallAtK(item.retrieved, retrievableRefs(item.relevant), 5))),
    recall_at_10: mean(scored.map((item) => recallAtK(item.retrieved, retrievableRefs(item.relevant), 10))),
    mrr: mean(scored.map((item) => (item.first_relevant_rank === null ? 0 : 1 / item.first_relevant_rank))),
  };
}

export interface AnsweredItem {
  result: EvalItemResult;
  mustIncludeMatched: boolean;
  leaked: boolean;
  allCitationsVerified: boolean;
  /** The reply passed every reply-style check (only judged when the item was answered). */
  replyStylePassed: boolean;
}

/** The AnswerMetrics of shared types over a full (non retrieval-only) run. */
export function answerMetrics(items: AnsweredItem[]): AnswerMetrics {
  const expectAnswer = items.filter((item) => item.result.expected === "answered");
  const expectNotFound = items.filter((item) => item.result.expected === "not_found");
  const answered = items.filter((item) => item.result.got === "answered");
  return {
    answer_accuracy: ratio(
      expectAnswer.filter((item) => item.result.got === "answered" && item.mustIncludeMatched).length,
      expectAnswer.length,
    ),
    not_found_accuracy: ratio(expectNotFound.filter((item) => item.result.got === "not_found").length, expectNotFound.length),
    false_not_found_rate: ratio(expectAnswer.filter((item) => item.result.got === "not_found").length, expectAnswer.length),
    leakage_rate: ratio(items.filter((item) => item.leaked).length, items.length),
    citation_verified_rate: ratio(answered.filter((item) => item.allCitationsVerified).length, answered.length),
    reply_style_rate: ratio(answered.filter((item) => item.replyStylePassed).length, answered.length),
  };
}

function mean(values: number[]): number {
  return values.length === 0 ? 0 : roundTo(values.reduce((total, value) => total + value, 0) / values.length, METRIC_DECIMALS);
}

/** numerator / denominator rounded; 0 when there is nothing to measure. */
function ratio(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : roundTo(numerator / denominator, METRIC_DECIMALS);
}
