import { warmSuggestedQuestions } from "../answer/warm-cache.js";
import type { AppContext } from "../app-context.js";
import { sumCostSince } from "../usage/usage-repository.js";

/**
 * Shared by `npm run warm-cache` and `npm run seed -- --warm-cache`. Answers cost money with a real
 * model and nothing with the extractive one, so the extractive provider is skipped unless forced.
 */
export async function runWarmCache(context: AppContext, force: boolean, log: (message: string) => void): Promise<void> {
  if (context.config.llmProvider === "extractive" && !force) {
    log("skipped: LLM_PROVIDER is extractive (pass --force to warm it anyway)");
    return;
  }
  const startedAt = new Date();
  const summary = await warmSuggestedQuestions(context.answerService, context.appDeps.suggestedQuestions, log);
  const cost = await sumCostSince(context.pool, startedAt);
  log(`${JSON.stringify(summary)}, cost $${cost.toFixed(4)} (${context.llm.answerModel.name})`);
}
