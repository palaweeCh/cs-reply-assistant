import type {
  AdminStats,
  AskRequest,
  AskResponse,
  CandidateStatus,
  DocumentDetail,
  DocumentSummary,
  EvalRunDetail,
  EvalRunSummary,
  FeedbackRequest,
  HealthResponse,
  OrderDetail,
  OrderSummary,
  Paginated,
  PiiReport,
  QaCandidate,
  QaCandidateDetail,
  QueryLogView,
  Quota,
  ReviewRequest,
  SalesChannel,
  SourceType,
  SuggestedQuestionsResponse,
  WhoAmIResponse,
} from "@cs/shared";

export interface PageQuery {
  page?: number;
  page_size?: number;
}

export interface DocumentQuery extends PageQuery {
  source_type?: SourceType;
  /** An order id, or "shared" for documents that belong to no order. */
  order_id?: string;
  q?: string;
}

export interface CandidateQuery extends PageQuery {
  status?: CandidateStatus;
  channel?: SalesChannel;
}

/**
 * Every call the web app makes. Implemented by the HTTP client and by the mock;
 * pages only see this interface (through useApi()).
 */
export interface Api {
  health(): Promise<HealthResponse>;
  /** Sample orders, newest first. */
  listOrders(): Promise<OrderSummary[]>;
  getOrder(orderId: string): Promise<OrderDetail>;
  suggestedQuestions(orderId: string | null): Promise<SuggestedQuestionsResponse>;
  getQuota(): Promise<Quota>;
  ask(body: AskRequest): Promise<AskResponse>;
  sendFeedback(queryId: string, body: FeedbackRequest): Promise<void>;

  /** `token` overrides the stored admin token, used to check a pasted token before saving it. */
  whoami(token?: string): Promise<WhoAmIResponse>;
  stats(): Promise<AdminStats>;
  listDocuments(query: DocumentQuery): Promise<Paginated<DocumentSummary>>;
  getDocument(documentId: string): Promise<DocumentDetail>;
  listCandidates(query: CandidateQuery): Promise<Paginated<QaCandidate>>;
  getCandidate(candidateId: string): Promise<QaCandidateDetail>;
  approveCandidate(candidateId: string, body: ReviewRequest): Promise<QaCandidate>;
  rejectCandidate(candidateId: string, body: ReviewRequest): Promise<QaCandidate>;
  listQueries(query: PageQuery): Promise<Paginated<QueryLogView>>;
  listEvalRuns(): Promise<EvalRunSummary[]>;
  getEvalRun(runId: string): Promise<EvalRunDetail>;
  piiReport(): Promise<PiiReport>;
}
