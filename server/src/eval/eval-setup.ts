import type { SearchMode } from "@cs/shared";
import { createAnswerService, type AnswerService } from "../answer/answer-service.js";
import type { AppContext } from "../app-context.js";
import type { EmbedderName } from "../embeddings/embedder.js";

/** An answer service like the API's, but retrieving with the eval's own mode and embedder. */
export function createEvalAnswerService(context: AppContext, mode: SearchMode, embedder: EmbedderName): AnswerService {
  return createAnswerService({
    pool: context.pool,
    search: context.search,
    answerModel: context.llm.answerModel,
    company: context.appDeps.company,
    retrieval: { mode, embedder, topK: context.config.retrievalTopK },
    limits: context.appDeps.limits,
    clock: context.appDeps.clock,
  });
}
