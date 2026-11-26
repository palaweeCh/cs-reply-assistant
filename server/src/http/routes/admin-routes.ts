import { Router } from "express";
import { z } from "zod";
import type { WhoAmIResponse } from "@cs/shared";
import { getAdminStats } from "../../admin/admin-stats.js";
import { countQueryLogs, listQueryLogs } from "../../answer/query-log-repository.js";
import { countCandidates, findCandidateDetail, listCandidates } from "../../chats/candidate-repository.js";
import { approveCandidate, rejectCandidate } from "../../chats/review-service.js";
import {
  countDocuments,
  findDocumentWithContent,
  listChunksOfDocument,
  listDocuments,
} from "../../documents/document-repository.js";
import { AppError } from "../../errors.js";
import { SALES_CHANNELS } from "../../orders/order.types.js";
import { findEvalRun, listEvalRuns } from "../../eval/eval-repository.js";
import { findPiiReport } from "../../pii/pii-measure.js";
import { isAdmin, requireAdmin } from "../admin-auth.js";
import type { AppDeps } from "../app-deps.js";
import { PaginationQuery, pageWindow, toPaginated } from "../pagination.js";
import { emptyToUndefined } from "../../text-input.js";
import { NoQuery, parseInput } from "../validate.js";
import { OrderIdSchema } from "./order-routes.js";

/** `order_id=shared` lists documents that belong to no order. */
const SHARED_ORDER_FILTER = "shared";
const MAX_NOTE_CHARS = 500;
const MAX_TITLE_QUERY_CHARS = 100;

const DocumentParams = z.object({ documentId: z.uuid() }).strict();
const CandidateParams = z.object({ candidateId: z.uuid() }).strict();
const RunParams = z.object({ runId: z.uuid() }).strict();
const DocumentsQuery = z
  .object({
    source_type: z.preprocess(emptyToUndefined, z.enum(["manual", "faq", "product", "order", "chat"]).optional()),
    order_id: z.preprocess(emptyToUndefined, OrderIdSchema.optional()),
    q: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(MAX_TITLE_QUERY_CHARS).optional()),
    ...PaginationQuery,
  })
  .strict();
const CandidatesQuery = z
  .object({
    status: z.preprocess(emptyToUndefined, z.enum(["pending", "approved", "rejected"]).optional()),
    channel: z.preprocess(emptyToUndefined, z.enum(SALES_CHANNELS).optional()),
    ...PaginationQuery,
  })
  .strict();
const PageQuery = z.object(PaginationQuery).strict();
const ReviewBody = z.object({ note: z.string().trim().max(MAX_NOTE_CHARS).optional() }).strict();

export function adminRoutes(deps: AppDeps): Router {
  const router = Router();
  const adminOnly = requireAdmin(deps.config.adminToken);

  router.get("/admin/whoami", (req, res) => {
    // whoami never errors, so stray query parameters are ignored rather than rejected.
    const body: WhoAmIResponse = { role: isAdmin(req, deps.config.adminToken) ? "admin" : "visitor" };
    res.json(body);
  });

  router.get("/admin/stats", async (req, res) => {
    parseInput(NoQuery, req.query);
    res.json(await getAdminStats(deps.pool, deps.config.monthlyBudgetUsd, deps.clock()));
  });

  router.get("/admin/documents", async (req, res) => {
    const query = parseInput(DocumentsQuery, req.query);
    const filter = {
      sourceType: query.source_type ?? null,
      orderId: query.order_id === SHARED_ORDER_FILTER ? null : query.order_id,
      titleQuery: query.q ?? null,
    };
    const page = { page: query.page, pageSize: query.page_size };
    const [items, total] = await Promise.all([
      listDocuments(deps.pool, filter, pageWindow(page)),
      countDocuments(deps.pool, filter),
    ]);
    res.json(toPaginated(items, total, page));
  });

  router.get("/admin/documents/:documentId", async (req, res) => {
    const { documentId } = parseInput(DocumentParams, req.params);
    parseInput(NoQuery, req.query);
    const document = await findDocumentWithContent(deps.pool, documentId);
    if (!document) throw new AppError("NOT_FOUND", "ไม่พบเอกสารนี้");
    res.json({ ...document, chunks: await listChunksOfDocument(deps.pool, documentId) });
  });

  router.get("/admin/candidates", async (req, res) => {
    const query = parseInput(CandidatesQuery, req.query);
    const filter = { status: query.status ?? null, channel: query.channel ?? null };
    const page = { page: query.page, pageSize: query.page_size };
    const [items, total] = await Promise.all([
      listCandidates(deps.pool, filter, pageWindow(page)),
      countCandidates(deps.pool, filter),
    ]);
    res.json(toPaginated(items, total, page));
  });

  router.get("/admin/candidates/:candidateId", async (req, res) => {
    const { candidateId } = parseInput(CandidateParams, req.params);
    parseInput(NoQuery, req.query);
    const candidate = await findCandidateDetail(deps.pool, candidateId);
    if (!candidate) throw new AppError("NOT_FOUND", "ไม่พบรายการนี้");
    res.json(candidate);
  });

  router.post("/admin/candidates/:candidateId/approve", adminOnly, async (req, res) => {
    const { candidateId } = parseInput(CandidateParams, req.params);
    const body = parseInput(ReviewBody, req.body ?? {});
    res.json(await approveCandidate(deps.pool, deps.indexEmbedders(), candidateId, body.note || null));
  });

  router.post("/admin/candidates/:candidateId/reject", adminOnly, async (req, res) => {
    const { candidateId } = parseInput(CandidateParams, req.params);
    const body = parseInput(ReviewBody, req.body ?? {});
    res.json(await rejectCandidate(deps.pool, candidateId, body.note || null));
  });

  router.get("/admin/queries", async (req, res) => {
    const query = parseInput(PageQuery, req.query);
    const page = { page: query.page, pageSize: query.page_size };
    const [items, total] = await Promise.all([
      listQueryLogs(deps.pool, pageWindow(page)),
      countQueryLogs(deps.pool),
    ]);
    // Visitors' free text may hold names the rules missed, so only the admin sees question text.
    const canSeeQuestions = isAdmin(req, deps.config.adminToken);
    const visibleItems = canSeeQuestions ? items : items.map((item) => ({ ...item, question: null }));
    res.json(toPaginated(visibleItems, total, page));
  });

  router.get("/admin/eval/runs", async (req, res) => {
    parseInput(NoQuery, req.query);
    res.json(await listEvalRuns(deps.pool));
  });

  router.get("/admin/eval/runs/:runId", async (req, res) => {
    const { runId } = parseInput(RunParams, req.params);
    parseInput(NoQuery, req.query);
    const run = await findEvalRun(deps.pool, runId);
    if (!run) throw new AppError("NOT_FOUND", "ไม่พบผลการทดสอบนี้");
    res.json(run);
  });

  router.get("/admin/pii-report", async (req, res) => {
    parseInput(NoQuery, req.query);
    const report = await findPiiReport(deps.pool);
    if (!report) throw new AppError("NOT_FOUND", "ยังไม่มีรายงาน กรุณารัน seed ก่อน");
    res.json(report);
  });

  return router;
}
