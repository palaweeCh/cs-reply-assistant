import type { AppConfig } from "../config/env.js";
import type { Logger } from "../config/logger.js";
import type { AnswerService } from "../answer/answer-service.js";
import type { Pool } from "../db/pool.js";
import type { Embedder } from "../embeddings/embedder.js";
import type { Company, SuggestedQuestions } from "../ingest/data-files.js";
import type { QuotaLimits } from "../usage/quota-service.js";

/** Everything the HTTP layer needs, built once by the composition root (src/app-context.ts). */
export interface AppDeps {
  config: AppConfig;
  pool: Pool;
  logger: Logger;
  answerService: AnswerService;
  /** Embedders used to index newly approved chat Q&A (EMBEDDERS_TO_INDEX). */
  indexEmbedders: () => Embedder[];
  company: Company | null;
  suggestedQuestions: SuggestedQuestions;
  limits: QuotaLimits;
  clock: () => Date;
}
