import { createHash } from "node:crypto";
import type { AnswerSource, AnswerStatus, AskResponse, RedactionSummary, SearchMode, SourceType } from "@cs/shared";
import { getIndexVersion } from "../db/app-state.js";
import type { Pool } from "../db/pool.js";
import { withTransaction } from "../db/transaction.js";
import type { EmbedderName } from "../embeddings/embedder.js";
import { AppError } from "../errors.js";
import type { Company } from "../ingest/data-files.js";
import {
  BilledModelError,
  ModelTimeoutError,
  NO_TOKEN_USAGE,
  type AnswerModel,
  type ContextSource,
  type TokenUsage,
} from "../llm/llm.types.js";
import { findOrder } from "../orders/order-repository.js";
import type { Order } from "../orders/order.types.js";
import { renderOrderSections } from "../orders/render-order.js";
import { redact, withoutPlaceholders } from "../pii/redact.js";
import type { SearchService } from "../search/search-service.js";
import type { RetrievedChunk } from "../search/search.types.js";
import { normalizeText } from "../search/tokenizer.js";
import { bangkokDayStart } from "../usage/bangkok-time.js";
import { costUsd, estimatedAnswerCostUsd } from "../usage/cost.js";
import {
  countCachedAnswer,
  getQuota,
  releaseQuestion,
  reserveQuestion,
  settleQuestion,
  type QuotaLimits,
  type QuotaReservation,
} from "../usage/quota-service.js";
import { WARM_CACHE_VISITOR } from "../usage/visitor.js";
import { findCachedAnswer, upsertCachedAnswer, type CachedAnswer } from "./answer-cache-repository.js";
import { isQuoteInSource } from "./citations.js";
import { NOT_FOUND_REPLY, notFoundCsNote } from "./not-found-message.js";
import { findQueryLogIdForAnswer, insertCacheHitLog, insertQueryLog } from "./query-log-repository.js";

export interface RetrievalSettings {
  mode: SearchMode;
  embedder: EmbedderName;
  topK: number;
}

export interface AnswerServiceDeps {
  pool: Pool;
  search: SearchService;
  answerModel: AnswerModel;
  company: Company | null;
  retrieval: RetrievalSettings;
  limits: QuotaLimits;
  clock: () => Date;
}

export interface AskInput {
  orderId: string | null;
  question: string;
}

/** A question after order lookup and redaction: the only form that travels further. */
interface PreparedQuestion {
  order: Order | null;
  question: string;
  redactions: RedactionSummary[];
}

/** The verified result of retrieval plus generation, before caching and logging. */
export interface VerifiedAnswer {
  status: AnswerStatus;
  /** The reply to the customer; NOT_FOUND_REPLY when not_found. */
  answer: string;
  /** For the CS agent only: the not_found note, null when answered. */
  csNote: string | null;
  sources: AnswerSource[];
  model: string;
  usage: TokenUsage;
  costUsd: number;
  refused: boolean;
}

interface CacheKey {
  key: string;
  indexVersion: number;
}

interface ContextEntry extends ContextSource {
  sourceType: SourceType;
  orderId: string | null;
  snippet: string;
}

/**
 * The format of cached answer text. Part of the cache key: bump it whenever the answer text changes
 * shape or the rules that choose it change, so no answer cached under older rules is ever served.
 * 2 = customer-ready reply + cs_note. 3 = extractive replies normalized to the canonical ค่ะ/คะ voice.
 * 4 = extractive never answers from sentences that share only value words (ค่า, บาท) with the question.
 * 5 = shop replies ("ทางร้าน"); extractive counts an order section's or product's title toward its lines.
 * 6 = extractive replies have no opening ("ขอบคุณที่แจ้งเข้ามาค่ะ"); they start with the answer.
 * 7 = extractive counts a size or code the question names (ไซซ์ L) as a question word, even one letter long.
 */
export const ANSWER_FORMAT_VERSION = 7;

/** Shortest question accepted, counted after cleaning and redaction. */
export const MIN_QUESTION_CHARS = 2;

export type WarmResult = "already_cached" | "answered" | "not_found" | "refused";

export interface AnswerService {
  /** The public flow (docs/API.md › POST /api/ask): redact, cache, limits, answer, verify, log. */
  ask(input: AskInput, visitorHash: string): Promise<AskResponse>;
  /** Answers and caches a question without visitor limits (suggested questions); its cost is logged. */
  warm(input: AskInput): Promise<WarmResult>;
  /** The same redaction, scoped retrieval, generation and verification, without cache, limits or log (eval). */
  answerUncached(input: AskInput): Promise<VerifiedAnswer & { redactions: RedactionSummary[] }>;
}

/** A model call that failed after it may have been billed. */
interface BilledFailure {
  model: string;
  usage: TokenUsage;
  costUsd: number;
}

/**
 * Removes personal data from a question and normalizes it (NFC, single spaces). `allowlist` holds
 * the shop's own contacts and names, which are kept.
 */
export function redactQuestion(
  question: string,
  allowlist: string[] = [],
): { text: string; redactions: RedactionSummary[] } {
  const redaction = redact(question, { allowlist });
  return { text: redaction.text.normalize("NFC").replace(/\s+/g, " ").trim(), redactions: redaction.summary };
}

/**
 * The text every path searches, embeds and scores with: the redacted question without its
 * placeholders, which carry no topic. The API and the eval both use it; a language model still
 * receives the redacted question with placeholders.
 */
export function searchTextOf(redactedQuestion: string): string {
  return withoutPlaceholders(redactedQuestion);
}

export function createAnswerService(deps: AnswerServiceDeps): AnswerService {
  async function prepareQuestion(input: AskInput): Promise<PreparedQuestion> {
    const redacted = redactQuestion(input.question, deps.company?.allowlist ?? []);
    // Invisible characters pass the route's length check but are removed by cleanInput.
    if (redacted.text.length < MIN_QUESTION_CHARS) {
      throw new AppError("VALIDATION_ERROR", "ข้อมูลที่ส่งมาไม่ถูกต้อง: question");
    }
    const order = input.orderId === null ? null : await findOrder(deps.pool, input.orderId);
    if (input.orderId !== null && order === null) throw new AppError("ORDER_NOT_FOUND");
    return { order, question: redacted.text, redactions: redacted.redactions };
  }

  async function generateVerifiedAnswer(prepared: PreparedQuestion): Promise<VerifiedAnswer> {
    const chunks = await deps.search.searchChunks({
      question: searchTextOf(prepared.question),
      scope: { orderId: prepared.order?.id ?? null },
      mode: deps.retrieval.mode,
      embedder: deps.retrieval.embedder,
      topK: deps.retrieval.topK,
    });
    const context = buildContext(prepared.order, chunks);
    const generated = await deps.answerModel.generate({
      question: prepared.question,
      searchText: searchTextOf(prepared.question),
      sources: context.map((entry) => ({ id: entry.id, sourceRef: entry.sourceRef, title: entry.title, text: entry.text })),
    });
    const sources = generated.status === "answered" ? citedSources(context, generated.citations) : [];
    const answered = sources.some((source) => source.verified);
    return {
      status: answered ? "answered" : "not_found",
      answer: answered ? generated.answer : NOT_FOUND_REPLY,
      csNote: csNoteOf(answered ? "answered" : "not_found"),
      sources: answered ? sources : [],
      model: generated.model,
      usage: generated.usage,
      costUsd: costUsd(generated.usage, generated.model, deps.answerModel.name),
      refused: generated.refused,
    };
  }

  /** The CS-only note for a status, computed when responding so cached answers get the current one. */
  function csNoteOf(status: AnswerStatus): string | null {
    return status === "not_found" ? notFoundCsNote(deps.company) : null;
  }

  async function cacheKeyOf(prepared: PreparedQuestion): Promise<CacheKey> {
    const indexVersion = await getIndexVersion(deps.pool);
    const key = createHash("sha256")
      .update(
        JSON.stringify([
          ANSWER_FORMAT_VERSION,
          prepared.order?.id ?? null,
          normalizeText(prepared.question),
          indexVersion,
          deps.answerModel.name,
          deps.retrieval,
        ]),
      )
      .digest("hex");
    return { key, indexVersion };
  }

  /**
   * Logs the answered question and caches the answer in one transaction, settling the budget hold
   * if there is one; returns the query log id.
   */
  async function logAndCache(
    visitorHash: string,
    prepared: PreparedQuestion,
    answer: CachedAnswer,
    result: VerifiedAnswer,
    latencyMs: number,
    cache: CacheKey,
    reservation: QuotaReservation | null,
  ): Promise<string> {
    return withTransaction(deps.pool, async (transaction) => {
      const queryLogId = await insertQueryLog(transaction, {
        ...logFields(visitorHash, prepared, answer, latencyMs, deps.clock()),
        ...billedTokens(result.usage),
        cached: false,
        costUsd: result.costUsd,
        // Refusals are not cached, so the next ask of the same question tries the model again.
        cacheKey: result.refused ? null : cache.key,
        failed: false,
      });
      if (!result.refused) await upsertCachedAnswer(transaction, cache.key, cache.indexVersion, answer);
      if (reservation) await settleQuestion(transaction, reservation);
      return queryLogId;
    });
  }

  /** Records the cost of a billed call whose output was unusable; the question stays counted. */
  async function logBilledFailure(
    visitorHash: string,
    prepared: PreparedQuestion,
    failure: BilledFailure,
    latencyMs: number,
    reservation: QuotaReservation | null,
  ): Promise<void> {
    const failedAnswer: CachedAnswer = { status: "not_found", answer: "", sources: [], model: failure.model };
    await withTransaction(deps.pool, async (transaction) => {
      await insertQueryLog(transaction, {
        ...logFields(visitorHash, prepared, failedAnswer, latencyMs, deps.clock()),
        ...billedTokens(failure.usage),
        cached: false,
        costUsd: failure.costUsd,
        cacheKey: null,
        failed: true,
      });
      if (reservation) await settleQuestion(transaction, reservation);
    });
  }

  /**
   * What a failed call cost: the logged usage of a billed one, or the estimate for a timeout
   * (usage unknown, maybe billed). Null when the model was never reached.
   */
  function billedFailureOf(error: unknown): BilledFailure | null {
    if (error instanceof BilledModelError) {
      return { model: error.model, usage: error.usage, costUsd: costUsd(error.usage, error.model, deps.answerModel.name) };
    }
    if (error instanceof ModelTimeoutError) {
      const model = deps.answerModel.name;
      return { model, usage: NO_TOKEN_USAGE, costUsd: estimatedAnswerCostUsd(model) };
    }
    return null;
  }

  /**
   * Generates, logs and caches an answer for an accepted question. A billed (or timed-out) failure
   * keeps the question counted and logs its cost; a failure before the model was reached gives it back.
   */
  async function answerAndLog(
    visitorHash: string,
    prepared: PreparedQuestion,
    cache: CacheKey,
    reservation: QuotaReservation | null,
    startedAt: number,
  ): Promise<{ queryLogId: string; answer: CachedAnswer; latencyMs: number; refused: boolean }> {
    let result: VerifiedAnswer;
    try {
      result = await generateVerifiedAnswer(prepared);
    } catch (error) {
      const billed = billedFailureOf(error);
      if (billed) {
        await logBilledFailure(visitorHash, prepared, billed, Date.now() - startedAt, reservation);
      } else if (reservation) {
        await releaseQuestion(deps.pool, reservation);
      }
      throw error;
    }
    const latencyMs = Date.now() - startedAt;
    const answer: CachedAnswer = { status: result.status, answer: result.answer, sources: result.sources, model: result.model };
    const queryLogId = await logAndCache(visitorHash, prepared, answer, result, latencyMs, cache, reservation);
    return { queryLogId, answer, latencyMs, refused: result.refused };
  }

  /** A cache hit: capped per visitor per day, and logged once per visitor, answer and day. */
  async function serveCached(
    visitorHash: string,
    prepared: PreparedQuestion,
    cached: CachedAnswer,
    cache: CacheKey,
    startedAt: number,
  ): Promise<AskResponse> {
    const now = deps.clock();
    await countCachedAnswer(deps.pool, visitorHash, deps.limits, now);
    const latencyMs = Date.now() - startedAt;
    const dayStart = bangkokDayStart(now);
    const earlierId = await findQueryLogIdForAnswer(deps.pool, visitorHash, cache.key, dayStart);
    const queryLogId =
      earlierId ??
      (await insertCacheHitLog(
        deps.pool,
        {
          ...logFields(visitorHash, prepared, cached, latencyMs, now),
          cached: true,
          inputTokens: 0,
          outputTokens: 0,
          costUsd: 0,
          cacheKey: cache.key,
          failed: false,
        },
        dayStart,
      ));
    const quota = await getQuota(deps.pool, visitorHash, deps.limits, deps.clock());
    return {
      id: queryLogId,
      question: prepared.question,
      ...cached,
      cs_note: csNoteOf(cached.status),
      redactions: prepared.redactions,
      cached: true,
      latency_ms: latencyMs,
      quota,
    };
  }

  return {
    async ask(input, visitorHash) {
      const startedAt = Date.now();
      const prepared = await prepareQuestion(input);
      const cache = await cacheKeyOf(prepared);
      const cached = await findCachedAnswer(deps.pool, cache.key);
      if (cached) return serveCached(visitorHash, prepared, cached, cache, startedAt);

      const reservation = await reserveQuestion(
        deps.pool,
        visitorHash,
        deps.limits,
        estimatedAnswerCostUsd(deps.answerModel.name),
        deps.clock(),
      );
      const { queryLogId, answer, latencyMs } = await answerAndLog(visitorHash, prepared, cache, reservation, startedAt);
      const quota = await getQuota(deps.pool, visitorHash, deps.limits, deps.clock());
      return {
        id: queryLogId,
        question: prepared.question,
        ...answer,
        cs_note: csNoteOf(answer.status),
        redactions: prepared.redactions,
        cached: false,
        latency_ms: latencyMs,
        quota,
      };
    },

    async warm(input) {
      const startedAt = Date.now();
      const prepared = await prepareQuestion(input);
      const cache = await cacheKeyOf(prepared);
      if (await findCachedAnswer(deps.pool, cache.key)) return "already_cached";
      const { answer, refused } = await answerAndLog(WARM_CACHE_VISITOR, prepared, cache, null, startedAt);
      return refused ? "refused" : answer.status;
    },

    async answerUncached(input) {
      const prepared = await prepareQuestion(input);
      const result = await generateVerifiedAnswer(prepared);
      return { ...result, redactions: prepared.redactions };
    },
  };
}

/**
 * Numbered context: every section of the chosen order (always relevant, like a live read of the
 * shopper's order) then the retrieved chunks, minus any chunk of a document already present.
 */
function buildContext(order: Order | null, chunks: RetrievedChunk[]): ContextEntry[] {
  const orderEntries = order
    ? renderOrderSections(order).map((section) => ({
        sourceRef: section.source_ref,
        sourceType: "order" as const,
        orderId: order.id,
        title: section.title,
        text: `${section.title}\n${section.content}`,
        snippet: section.content,
      }))
    : [];
  const orderRefs = new Set(orderEntries.map((entry) => entry.sourceRef));
  const chunkEntries = chunks
    .filter((chunk) => !orderRefs.has(chunk.sourceRef))
    .map((chunk) => ({
      sourceRef: chunk.sourceRef,
      sourceType: chunk.sourceType,
      orderId: chunk.orderId,
      title: chunk.title,
      text: chunk.content,
      snippet: stripTitleLine(chunk.content, chunk.title),
    }));
  return [...orderEntries, ...chunkEntries].map((entry, index) => ({ ...entry, id: `S${index + 1}` }));
}

/**
 * One AnswerSource per cited context entry, in citation order. When an entry is cited more than
 * once, its first verified quote is shown. Citations naming an unknown source id are dropped.
 */
function citedSources(context: ContextEntry[], citations: { sourceId: string; quote: string }[]): AnswerSource[] {
  const byId = new Map(context.map((entry) => [entry.id, entry]));
  const sources = new Map<string, AnswerSource>();
  for (const citation of citations) {
    const entry = byId.get(citation.sourceId);
    if (!entry) continue;
    const quote = citation.quote.trim() === "" ? null : citation.quote;
    const verified = quote !== null && isQuoteInSource(quote, entry.text);
    const existing = sources.get(entry.id);
    if (existing && (existing.verified || !verified)) continue;
    sources.set(entry.id, {
      source_ref: entry.sourceRef,
      source_type: entry.sourceType,
      title: entry.title,
      order_id: entry.orderId,
      snippet: entry.snippet,
      quote,
      verified,
    });
  }
  return [...sources.values()];
}

/** Token columns of query_logs: all input (cached or not) and output. */
function billedTokens(usage: TokenUsage): { inputTokens: number; outputTokens: number } {
  return {
    inputTokens: usage.inputTokens + usage.cacheReadInputTokens + usage.cacheCreationInputTokens,
    outputTokens: usage.outputTokens,
  };
}

function stripTitleLine(content: string, title: string): string {
  return content.startsWith(`${title}\n`) ? content.slice(title.length + 1) : content;
}

function logFields(visitorHash: string, prepared: PreparedQuestion, answer: CachedAnswer, latencyMs: number, createdAt: Date) {
  return {
    createdAt,
    visitorHash,
    orderId: prepared.order?.id ?? null,
    question: prepared.question,
    status: answer.status,
    answer: answer.answer,
    sources: answer.sources,
    redactions: prepared.redactions,
    model: answer.model,
    latencyMs,
  };
}
