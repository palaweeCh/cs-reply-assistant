// In-memory implementation of Api for VITE_API_MOCK=1 and tests. State lives for the page view.
//
// Demo triggers (type them anywhere in a question):
//   [429]    → RATE_LIMITED          [cap] → DAILY_CAP_REACHED
//   [budget] → BUDGET_EXCEEDED       [503] → LLM_UNAVAILABLE
// Admin token accepted by the mock: MOCK_ADMIN_TOKEN below.
import type {
  AskResponse,
  DocumentDetail,
  DocumentSummary,
  ErrorCode,
  Paginated,
  PiiType,
  QaCandidate,
  QaCandidateDetail,
  QueryLogView,
  Quota,
  RedactionSummary,
  SourceType,
} from "@cs/shared";
import { ApiRequestError } from "../errors";
import { readAdminToken } from "../token";
import type { Api, PageQuery } from "../types";
import { PII_REPORT, buildCandidates, buildDocuments, buildEvalRuns, buildQueryLogs, chatDoc, knowledgeToDocument, mockUuid } from "./admin";
import { SUGGESTED, answerQuestion, type KnowledgeDoc } from "./knowledge";
import { MOCK_ORDERS, findOrder, orderSuggestions, ordersNewestFirst, toOrderDetail, toOrderSummary } from "./orders";

export const MOCK_ADMIN_TOKEN = "mock-admin-token";

export interface MockApiOptions {
  /** Delay for read calls; 0 in tests. */
  delayMs?: number;
  /** Delay for POST /ask, to show the loading state. */
  askDelayMs?: number;
  quotaLimit?: number;
  /** Questions already used today when the mock starts. */
  quotaUsed?: number;
  now?: () => number;
}

const BANGKOK_OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;

const PII_PATTERNS: [PiiType, RegExp, string][] = [
  ["email", /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[อีเมล]"],
  ["national_id", /\d[- ]?\d{4}[- ]?\d{5}[- ]?\d{2}[- ]?\d(?!\d)/g, "[เลขบัตรประชาชน]"],
  ["bank_account", /\d{3}-\d-\d{5}-\d(?!\d)/g, "[เลขบัญชี]"],
  ["phone", /0\d{1,2}[- ]?\d{3}[- ]?\d{4}(?!\d)/g, "[เบอร์โทร]"],
  ["address", /(?:บ้านเลขที่\s?)?\d+\/\d+\s?(?:หมู่|ม\.|ซอย|ซ\.|ถนน|ถ\.)[^\n,]{0,40}/g, "[ที่อยู่]"],
  ["name", /(?:คุณ|นางสาว|นาย|นาง|น\.ส\.)\s?[ก-๙]{2,}/g, "[ชื่อ]"],
];

function redact(question: string): { text: string; redactions: RedactionSummary[] } {
  let text = question;
  const redactions: RedactionSummary[] = [];
  for (const [type, pattern, token] of PII_PATTERNS) {
    let count = 0;
    text = text.replace(pattern, () => {
      count++;
      return token;
    });
    if (count > 0) redactions.push({ type, count });
  }
  return { text, redactions };
}

const normalize = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

function fail(status: number, code: ErrorCode, message: string, retryable = false, retryAfterSeconds: number | null = null): never {
  throw new ApiRequestError({ status, code, message, retryable, retryAfterSeconds });
}

function paginate<T>(items: T[], query: PageQuery): Paginated<T> {
  const page = query.page ?? 1;
  const pageSize = query.page_size ?? 20;
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    fail(400, "VALIDATION_ERROR", "page ต้องเป็นจำนวนเต็มตั้งแต่ 1 และ page_size ต้องอยู่ระหว่าง 1–100");
  }
  return { items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, page_size: pageSize };
}

const SOURCE_ORDER: SourceType[] = ["manual", "product", "faq", "order", "chat"];

function summarizeDocument({ content: _content, chunks: _chunks, ...summary }: DocumentDetail): DocumentSummary {
  return summary;
}

function summarizeCandidate({ transcript: _t, redactions: _r, ...summary }: QaCandidateDetail): QaCandidate {
  return summary;
}

export function createMockApi(options: MockApiOptions = {}): Api {
  const isTest = import.meta.env.MODE === "test";
  const delayMs = options.delayMs ?? (isTest ? 0 : 250);
  const askDelayMs = options.askDelayMs ?? (isTest ? 0 : 900);
  const now = options.now ?? Date.now;
  const quotaLimit = options.quotaLimit ?? 20;
  let quotaUsed = options.quotaUsed ?? 2;

  const startedAt = now();
  const candidates = buildCandidates(startedAt);
  const approvedChats: KnowledgeDoc[] = candidates.filter((c) => c.status === "approved").map(chatDoc);
  const documents = buildDocuments(startedAt, approvedChats);
  const queryLogs: QueryLogView[] = buildQueryLogs(startedAt);
  const evalRuns = buildEvalRuns(startedAt).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const answerCache = new Map<string, AskResponse>();
  const askedIds = new Set<string>();

  const wait = <T>(value: T, ms = delayMs): Promise<T> => {
    const copy = structuredClone(value);
    return ms > 0 ? new Promise((resolve) => setTimeout(() => resolve(copy), ms)) : Promise.resolve(copy);
  };

  const secondsUntil = (at: number) => Math.max(1, Math.ceil((at - now()) / 1000));
  const nextMidnight = () => (Math.floor((now() + BANGKOK_OFFSET_MS) / DAY_MS) + 1) * DAY_MS - BANGKOK_OFFSET_MS;
  const nextMonth = () => {
    const bkk = new Date(now() + BANGKOK_OFFSET_MS);
    return Date.UTC(bkk.getUTCFullYear(), bkk.getUTCMonth() + 1, 1) - BANGKOK_OFFSET_MS;
  };
  const quota = (): Quota => ({
    remaining_today: Math.max(0, quotaLimit - quotaUsed),
    limit_today: quotaLimit,
    resets_at: new Date(nextMidnight()).toISOString(),
  });

  const requireAdmin = () => {
    const token = readAdminToken();
    if (!token) fail(401, "UNAUTHORIZED", "ต้องใช้ admin token");
    if (token !== MOCK_ADMIN_TOKEN) fail(403, "FORBIDDEN", "admin token ไม่ถูกต้อง");
  };

  const findCandidate = (id: string) => {
    const found = candidates.find((c) => c.id === id);
    if (!found) fail(404, "NOT_FOUND", "ไม่พบรายการนี้");
    return found;
  };

  const review = (id: string, status: "approved" | "rejected", note: string | undefined) => {
    requireAdmin();
    if (note !== undefined && note.length > 500) fail(400, "VALIDATION_ERROR", "บันทึกยาวได้ไม่เกิน 500 ตัวอักษร");
    const candidate = findCandidate(id);
    if (candidate.status !== "pending") fail(409, "INVALID_STATE", "รายการนี้ไม่ได้อยู่ในสถานะรอตรวจ");
    candidate.status = status;
    candidate.review_note = note?.trim() ? note.trim() : null;
    candidate.reviewed_at = new Date(now()).toISOString();
    if (status === "approved") {
      // Approved Q&A becomes shared knowledge: listed as a document and citable in answers.
      approvedChats.push(chatDoc(candidate));
      documents.push(knowledgeToDocument(chatDoc(candidate), candidate.reviewed_at));
    }
    return wait(summarizeCandidate(candidate));
  };

  return {
    health: () =>
      wait({ status: "ok" as const, llm_provider: "anthropic" as const, embedder: "bge-m3", search_mode: "hybrid" as const, index_version: 7 }),

    listOrders: () => wait(ordersNewestFirst().map(toOrderSummary)),

    getOrder: async (orderId) => {
      const order = findOrder(orderId);
      if (!order) fail(404, "ORDER_NOT_FOUND", "ไม่พบคำสั่งซื้อนี้");
      return wait(toOrderDetail(order));
    },

    suggestedQuestions: async (orderId) => {
      if (orderId === null) return wait({ order_id: null, questions: SUGGESTED.general ?? [] });
      const order = findOrder(orderId);
      if (!order) fail(404, "ORDER_NOT_FOUND", "ไม่พบคำสั่งซื้อนี้");
      // Like the server: the order's own list, or [] when it has none.
      return wait({ order_id: orderId, questions: orderSuggestions(order.id) });
    },

    getQuota: () => wait(quota()),

    ask: async (body) => {
      const started = now();
      const question = body.question.trim();
      if (question.length < 2 || question.length > 500) {
        fail(400, "VALIDATION_ERROR", "question ต้องยาว 2–500 ตัวอักษร");
      }
      if (body.order_id !== null && !findOrder(body.order_id)) fail(404, "ORDER_NOT_FOUND", "ไม่พบคำสั่งซื้อนี้");

      const { text: redacted, redactions } = redact(question);
      const cacheKey = `${body.order_id ?? "-"}|${normalize(redacted)}`;
      const hit = answerCache.get(cacheKey);
      if (hit) {
        const id = mockUuid(`ask:${now()}:${Math.random()}`);
        askedIds.add(id);
        return wait<AskResponse>({ ...hit, id, cached: true, latency_ms: 35, redactions, quota: quota() }, delayMs);
      }

      if (redacted.includes("[429]") || quotaUsed >= quotaLimit) {
        fail(429, "RATE_LIMITED", `วันนี้คุณถามครบ ${quotaLimit} คำถามแล้ว`, true, secondsUntil(nextMidnight()));
      }
      if (redacted.includes("[cap]")) {
        fail(429, "DAILY_CAP_REACHED", "วันนี้เว็บรับคำถามครบจำนวนแล้ว", true, secondsUntil(nextMidnight()));
      }
      if (redacted.includes("[budget]")) {
        fail(429, "BUDGET_EXCEEDED", "งบค่า AI ของเดือนนี้หมดแล้ว", true, secondsUntil(nextMonth()));
      }
      if (redacted.includes("[503]")) {
        await wait(null, askDelayMs);
        fail(503, "LLM_UNAVAILABLE", "โมเดลสร้างคำตอบไม่ตอบสนอง", true);
      }

      quotaUsed++;
      const result = answerQuestion(body.order_id, redacted, approvedChats);
      const id = mockUuid(`ask:${now()}:${Math.random()}`);
      const latency = 1200 + Math.floor(Math.random() * 1600);
      const response: AskResponse = {
        id,
        question: redacted,
        status: result.status,
        answer: result.answer,
        cs_note: result.cs_note,
        sources: result.sources,
        redactions,
        cached: false,
        model: "claude-sonnet-5-5",
        latency_ms: latency,
        quota: quota(),
      };
      answerCache.set(cacheKey, response);
      askedIds.add(id);
      queryLogs.unshift({
        id,
        order_id: body.order_id,
        question: redacted,
        status: result.status,
        cached: false,
        model: response.model,
        latency_ms: latency,
        cost_usd: 0.0091,
        feedback: null,
        created_at: new Date(started).toISOString(),
      });
      return wait(response, askDelayMs);
    },

    sendFeedback: async (queryId, body) => {
      if (!askedIds.has(queryId)) fail(404, "NOT_FOUND", "ไม่พบคำถามนี้");
      if (body.rating !== 1 && body.rating !== -1) fail(400, "VALIDATION_ERROR", "rating ต้องเป็น 1 หรือ -1");
      if (body.comment !== undefined && body.comment.length > 500) {
        fail(400, "VALIDATION_ERROR", "ความเห็นยาวได้ไม่เกิน 500 ตัวอักษร");
      }
      const log = queryLogs.find((l) => l.id === queryId);
      if (log) log.feedback = body.rating;
      return wait(undefined);
    },

    whoami: (token) => wait({ role: (token ?? readAdminToken()) === MOCK_ADMIN_TOKEN ? "admin" : "visitor" } as const),

    stats: () => {
      const documents_by_type = { manual: 0, faq: 0, product: 0, order: 0, chat: 0 };
      for (const d of documents) documents_by_type[d.source_type]++;
      const candidates_by_status = { pending: 0, approved: 0, rejected: 0 };
      for (const c of candidates) candidates_by_status[c.status]++;
      const todayStart = nextMidnight() - DAY_MS;
      const rated = queryLogs.filter((l) => l.feedback !== null);
      return wait({
        orders: MOCK_ORDERS.length,
        documents_by_type,
        chunks: documents.reduce((sum, d) => sum + d.chunk_count, 0),
        candidates_by_status,
        questions_today: queryLogs.filter((l) => Date.parse(l.created_at) >= todayStart).length,
        questions_total: queryLogs.length,
        not_found_rate: queryLogs.filter((l) => l.status === "not_found").length / Math.max(1, queryLogs.length),
        positive_feedback_rate: rated.length ? rated.filter((l) => l.feedback === 1).length / rated.length : null,
        cost_this_month_usd: Number(queryLogs.reduce((sum, l) => sum + l.cost_usd, 0).toFixed(4)),
        monthly_budget_usd: 5,
      });
    },

    listDocuments: async (query) => {
      const q = query.q?.trim().toLowerCase();
      const filtered = documents
        .filter((d) => !query.source_type || d.source_type === query.source_type)
        .filter((d) => {
          if (!query.order_id) return true;
          return query.order_id === "shared" ? d.order_id === null : d.order_id === query.order_id;
        })
        .filter((d) => !q || d.title.toLowerCase().includes(q))
        .sort(
          (a, b) =>
            SOURCE_ORDER.indexOf(a.source_type) - SOURCE_ORDER.indexOf(b.source_type) ||
            a.source_ref.localeCompare(b.source_ref),
        );
      return wait(paginate(filtered.map(summarizeDocument), query));
    },

    getDocument: async (documentId) => {
      const doc = documents.find((d) => d.id === documentId);
      if (!doc) fail(404, "NOT_FOUND", "ไม่พบเอกสารนี้");
      return wait(doc);
    },

    listCandidates: async (query) => {
      const filtered = candidates
        .filter((c) => !query.status || c.status === query.status)
        .filter((c) => !query.channel || c.channel === query.channel)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
      return wait(paginate(filtered.map(summarizeCandidate), query));
    },

    getCandidate: async (candidateId) => wait(findCandidate(candidateId)),
    approveCandidate: async (candidateId, body) => review(candidateId, "approved", body.note),
    rejectCandidate: async (candidateId, body) => review(candidateId, "rejected", body.note),

    // Like the server: question text only for a valid admin token; a wrong token counts as a visitor.
    listQueries: async (query) => {
      const admin = readAdminToken() === MOCK_ADMIN_TOKEN;
      return wait(paginate(admin ? queryLogs : queryLogs.map((log) => ({ ...log, question: null })), query));
    },

    listEvalRuns: () => wait(evalRuns.map(({ items: _items, ...summary }) => summary)),

    getEvalRun: async (runId) => {
      const run = evalRuns.find((r) => r.id === runId);
      if (!run) fail(404, "NOT_FOUND", "ไม่พบผลการทดสอบนี้");
      return wait(run);
    },

    piiReport: () => wait(PII_REPORT),
  };
}
