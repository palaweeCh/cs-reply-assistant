import type {
  AdminStats,
  AskResponse,
  DocumentDetail,
  DocumentSummary,
  EvalRunDetail,
  EvalRunSummary,
  HealthResponse,
  OrderDetail,
  OrderSummary,
  Paginated,
  PiiReport,
  QaCandidate,
  QaCandidateDetail,
  QueryLogView,
  Quota,
  SuggestedQuestionsResponse,
  WhoAmIResponse,
} from "@cs/shared";
import { errorFromResponse, networkError } from "./errors";
import { readAdminToken } from "./token";
import type { Api } from "./types";

type QueryValue = string | number | null | undefined;

interface RequestOptions {
  query?: Record<string, QueryValue>;
  body?: unknown;
  /** Admin token to send instead of the stored one. */
  token?: string;
}

export interface HttpApiOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  getAdminToken?: () => string | null;
}

function buildUrl(baseUrl: string, path: string, query?: Record<string, QueryValue>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return `${baseUrl}${path}${qs ? `?${qs}` : ""}`;
}

export function createHttpApi(options: HttpApiOptions = {}): Api {
  const baseUrl = options.baseUrl ?? "/api";
  const fetchImpl = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  const getAdminToken = options.getAdminToken ?? readAdminToken;

  async function request<T>(method: "GET" | "POST", path: string, opts: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    if (path.startsWith("/admin")) {
      const token = opts.token ?? getAdminToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }

    let res: Response;
    try {
      res = await fetchImpl(buildUrl(baseUrl, path, opts.query), {
        method,
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      });
    } catch (cause) {
      throw networkError(cause);
    }

    if (!res.ok) throw await errorFromResponse(res);
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  const enc = encodeURIComponent;

  return {
    health: () => request<HealthResponse>("GET", "/health"),
    listOrders: () => request<OrderSummary[]>("GET", "/orders"),
    getOrder: (orderId) => request<OrderDetail>("GET", `/orders/${enc(orderId)}`),
    suggestedQuestions: (orderId) =>
      request<SuggestedQuestionsResponse>("GET", "/suggested-questions", { query: { order_id: orderId } }),
    getQuota: () => request<Quota>("GET", "/quota"),
    ask: (body) => request<AskResponse>("POST", "/ask", { body }),
    sendFeedback: (queryId, body) => request<void>("POST", `/ask/${enc(queryId)}/feedback`, { body }),

    whoami: (token) => request<WhoAmIResponse>("GET", "/admin/whoami", { token }),
    stats: () => request<AdminStats>("GET", "/admin/stats"),
    listDocuments: (query) =>
      request<Paginated<DocumentSummary>>("GET", "/admin/documents", { query: { ...query } }),
    getDocument: (documentId) => request<DocumentDetail>("GET", `/admin/documents/${enc(documentId)}`),
    listCandidates: (query) =>
      request<Paginated<QaCandidate>>("GET", "/admin/candidates", { query: { ...query } }),
    getCandidate: (candidateId) =>
      request<QaCandidateDetail>("GET", `/admin/candidates/${enc(candidateId)}`),
    approveCandidate: (candidateId, body) =>
      request<QaCandidate>("POST", `/admin/candidates/${enc(candidateId)}/approve`, { body }),
    rejectCandidate: (candidateId, body) =>
      request<QaCandidate>("POST", `/admin/candidates/${enc(candidateId)}/reject`, { body }),
    listQueries: (query) => request<Paginated<QueryLogView>>("GET", "/admin/queries", { query: { ...query } }),
    listEvalRuns: () => request<EvalRunSummary[]>("GET", "/admin/eval/runs"),
    getEvalRun: (runId) => request<EvalRunDetail>("GET", `/admin/eval/runs/${enc(runId)}`),
    piiReport: () => request<PiiReport>("GET", "/admin/pii-report"),
  };
}
