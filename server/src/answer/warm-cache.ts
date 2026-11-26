import type { SuggestedQuestions } from "../ingest/data-files.js";
import type { AnswerService, WarmResult } from "./answer-service.js";

/** suggested-questions.json key whose questions are asked with no order. */
const GENERAL_QUESTIONS_KEY = "general";

export type WarmSummary = Record<WarmResult | "failed", number>;

/**
 * Answers every suggested question for its order (general ones with no order) and caches it, so
 * a visitor clicking a suggestion gets a free cache hit. A failed question is counted and skipped.
 */
export async function warmSuggestedQuestions(
  answerService: AnswerService,
  suggestedQuestions: SuggestedQuestions,
  log: (message: string) => void,
): Promise<WarmSummary> {
  const summary: WarmSummary = { already_cached: 0, answered: 0, not_found: 0, refused: 0, failed: 0 };
  for (const [key, questions] of Object.entries(suggestedQuestions)) {
    const orderId = key === GENERAL_QUESTIONS_KEY ? null : key;
    for (const question of questions) {
      try {
        summary[await answerService.warm({ orderId, question })] += 1;
      } catch (error) {
        summary.failed += 1;
        log(`failed (${orderId ?? "general"}): ${error instanceof Error ? error.name : "error"}`);
      }
    }
  }
  return summary;
}
