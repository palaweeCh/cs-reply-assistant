// API contract shared by server and web. The server is the source of truth for behaviour;
// docs/API.md describes each endpoint that returns these shapes.

// manual = shop policies, product = one catalog item, order = a section rendered from one order (never
// searched; injected when that order is chosen), chat = an approved Q&A from a past chat.
export type SourceType = "manual" | "faq" | "product" | "order" | "chat";

export type PiiType = "name" | "phone" | "national_id" | "email" | "bank_account" | "address";

export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "ORDER_NOT_FOUND"
  | "RATE_LIMITED"
  | "DAILY_CAP_REACHED"
  | "BUDGET_EXCEEDED"
  | "LLM_UNAVAILABLE"
  | "INVALID_STATE"
  | "INTERNAL_ERROR";

export interface ApiError {
  error: {
    code: ErrorCode;
    message: string;
    retryable: boolean;
  };
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

// ---------- health ----------

export interface HealthResponse {
  status: "ok";
  llm_provider: "anthropic" | "extractive";
  embedder: string;
  search_mode: SearchMode;
  index_version: number;
}

export type SearchMode = "hybrid" | "vector" | "keyword";

// ---------- orders ----------
// Fictional sample orders (data/orders.json). They hold no personal data: no name, phone or address,
// only the destination province.

export type SalesChannel = "website" | "line" | "marketplace";

export type OrderStatus =
  | "awaiting_payment"
  | "paid"
  | "packing"
  | "shipped"
  | "delivered"
  | "delivery_failed"
  | "returned_to_sender"
  | "cancelled"
  | "return_requested"
  | "refunded";

export interface OrderSummary {
  id: string; // the order number, e.g. "BT2610-0142"
  channel: SalesChannel;
  status: OrderStatus;
  status_label: string; // Thai, e.g. "จัดส่งแล้ว"
  ordered_at: string; // ISO
  item_count: number; // sum of quantities
  total_thb: number; // items − discounts + shipping
}

export interface OrderSection {
  source_ref: string; // "order:<order_id>#<section_id>"
  section_id: string;
  title: string;
  content: string; // Thai text rendered from the order
}

export interface OrderDetail extends OrderSummary {
  sections: OrderSection[];
}

export interface SuggestedQuestionsResponse {
  order_id: string | null;
  questions: string[];
}

// ---------- ask ----------

export interface AskRequest {
  order_id: string | null; // null = general question, shared knowledge only
  question: string; // 2..500 chars after trim
}

export type AnswerStatus = "answered" | "not_found";

export interface AnswerSource {
  source_ref: string; // "manual:<file>#<anchor>" | "faq:<id>" | "product:<id>" | "order:<id>#<section>" | "chat:<chat_id>"
  source_type: SourceType;
  title: string; // human readable path, e.g. "นโยบายร้าน › การคืนสินค้า › เงื่อนไขการคืน"
  order_id: string | null; // set only for order sections
  snippet: string; // the chunk text shown when the user expands the source
  quote: string | null; // exact text the model cited from the snippet; null when the model cited the source without a quote
  verified: boolean; // quote was found in the source text by the server (always false when quote is null)
}

export interface RedactionSummary {
  type: PiiType;
  count: number;
}

export interface Quota {
  remaining_today: number;
  limit_today: number;
  resets_at: string; // ISO time of next midnight Asia/Bangkok
}

export interface AskResponse {
  id: string; // query log id, used for feedback
  question: string; // the question after personal data was removed: exactly what was searched and sent to the model
  status: AnswerStatus;
  // The reply the CS agent can send to the customer as is: polite spoken Thai, no greeting or sign-off,
  // polite particles in the ค่ะ/คะ form (the web can switch them to ครับ). For not_found: a fixed holding
  // reply saying the team will check and get back to the customer.
  answer: string;
  // For the CS agent only, never sent to the customer. not_found: why there is no answer and which team
  // to ask. null when answered.
  cs_note: string | null;
  sources: AnswerSource[]; // empty when not_found
  redactions: RedactionSummary[]; // personal data removed from the question before it was processed
  cached: boolean;
  model: string; // e.g. "claude-sonnet-5-5" or "extractive"
  latency_ms: number;
  quota: Quota;
}

export interface FeedbackRequest {
  rating: 1 | -1;
  comment?: string; // up to 500 chars
}

// ---------- admin (read is public, write needs the admin token) ----------

export interface WhoAmIResponse {
  role: "admin" | "visitor";
}

export interface AdminStats {
  orders: number;
  documents_by_type: Record<SourceType, number>;
  chunks: number;
  candidates_by_status: Record<CandidateStatus, number>;
  questions_today: number;
  questions_total: number;
  not_found_rate: number; // 0..1 over all logged questions
  positive_feedback_rate: number | null; // null when there is no feedback yet
  cost_this_month_usd: number;
  monthly_budget_usd: number;
}

export interface DocumentSummary {
  id: string;
  source_ref: string;
  source_type: SourceType;
  order_id: string | null;
  title: string;
  chunk_count: number;
  updated_at: string;
}

export interface ChunkView {
  id: string;
  chunk_index: number;
  content: string;
}

export interface DocumentDetail extends DocumentSummary {
  content: string;
  chunks: ChunkView[];
}

export type CandidateStatus = "pending" | "approved" | "rejected";

export interface ChatMessageView {
  from: "customer" | "agent";
  text: string; // already redacted
  at: string;
}

export interface QaCandidate {
  id: string;
  chat_id: string;
  channel: SalesChannel; // where the past chat happened
  question: string;
  answer: string;
  status: CandidateStatus;
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface QaCandidateDetail extends QaCandidate {
  transcript: ChatMessageView[];
  redactions: RedactionSummary[];
}

export interface ReviewRequest {
  note?: string; // up to 500 chars
}

export interface QueryLogView {
  id: string;
  order_id: string | null;
  question: string | null; // redacted; null for visitors (only the admin token sees question text)
  status: AnswerStatus;
  cached: boolean;
  model: string;
  latency_ms: number;
  cost_usd: number;
  feedback: 1 | -1 | null;
  created_at: string;
}

// ---------- evaluation ----------

export interface RetrievalMetrics {
  recall_at_5: number;
  recall_at_10: number;
  mrr: number;
}

export interface AnswerMetrics {
  answer_accuracy: number; // expected "answer" items whose must_include all matched
  not_found_accuracy: number; // expected "not_found" items answered not_found
  false_not_found_rate: number; // expected "answer" items answered not_found
  leakage_rate: number; // items whose answer contained a must_not_include string
  citation_verified_rate: number; // answered items whose sources were all verified
  // answered items whose reply passed the customer-ready checks (ARCHITECTURE.md › Reply style);
  // null for runs recorded before the check existed
  reply_style_rate: number | null;
}

export interface EvalRunSummary {
  id: string;
  label: string; // e.g. "hybrid · bge-m3 · claude-sonnet-5-5"
  embedder: string; // "none" for keyword-only runs
  search_mode: SearchMode;
  answer_model: string | null; // null = retrieval-only run
  question_count: number;
  retrieval: RetrievalMetrics;
  answer: AnswerMetrics | null;
  duration_ms: number;
  created_at: string;
}

export interface EvalItemResult {
  question_id: string;
  question: string;
  order_id: string | null;
  category: string;
  expected: AnswerStatus;
  got: AnswerStatus | null;
  retrieved: string[]; // source_refs in rank order
  relevant: string[];
  first_relevant_rank: number | null;
  passed: boolean;
  answer: string | null;
  // Stable English codes, optionally followed by ": <detail>". The web maps codes to Thai labels.
  // Codes: "missing_fact" (detail = the group's first alternative), "leaked_value" (detail = the string;
  // also any order number in the reply other than the chosen order's),
  // "expected_not_found", "unexpected_not_found", "citation_unverified", "relevant_not_retrieved",
  // "answer_error" (the answer path threw during the eval), "reply_style" (detail = the failed check:
  // "no_polite_particle", "wrong_particle" (ครับ instead of the canonical ค่ะ/คะ), "source_marker",
  // "internal_marker" or "too_long").
  failure_reasons: string[];
}

export interface EvalRunDetail extends EvalRunSummary {
  items: EvalItemResult[];
}

export interface PiiReport {
  chats_scanned: number;
  pii_planted: number;
  pii_removed: number;
  recall: number; // removed / planted
  by_type: { type: PiiType; planted: number; removed: number }[];
  // "hard" = values planted to stress the redactor (nicknames without a title, Thai digits, odd separators)
  by_difficulty: { difficulty: "standard" | "hard"; planted: number; removed: number }[];
  false_positives: number; // redactions that matched no planted value
}
