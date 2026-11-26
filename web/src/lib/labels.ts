import type { AnswerStatus, CandidateStatus, OrderStatus, PiiType, SalesChannel, SearchMode, SourceType } from "@cs/shared";

export const SOURCE_TYPE_LABEL: Record<SourceType, string> = {
  manual: "นโยบายร้าน",
  faq: "FAQ",
  product: "สินค้า",
  order: "ข้อมูลคำสั่งซื้อ",
  chat: "จากแชทที่อนุมัติแล้ว",
};

export const SOURCE_TYPES: SourceType[] = ["manual", "faq", "product", "order", "chat"];

/** Same wording as the server's status_label (data-core); used when only the status code is at hand. */
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  awaiting_payment: "รอชำระเงิน",
  paid: "ชำระเงินแล้ว",
  packing: "กำลังแพ็ก",
  shipped: "จัดส่งแล้ว",
  delivered: "จัดส่งสำเร็จ",
  delivery_failed: "จัดส่งไม่สำเร็จ",
  returned_to_sender: "พัสดุตีกลับ",
  cancelled: "ยกเลิก",
  return_requested: "ขอคืนสินค้า",
  refunded: "คืนเงินแล้ว",
};

/** Tone of the status chip: done, in progress, needs attention, or closed. */
export const ORDER_STATUS_TONE: Record<OrderStatus, "good" | "accent" | "warn" | "bad" | "neutral"> = {
  awaiting_payment: "warn",
  paid: "accent",
  packing: "accent",
  shipped: "accent",
  delivered: "good",
  delivery_failed: "bad",
  returned_to_sender: "bad",
  cancelled: "neutral",
  return_requested: "warn",
  refunded: "neutral",
};

export const SALES_CHANNEL_LABEL: Record<SalesChannel, string> = {
  website: "เว็บไซต์",
  line: "LINE",
  marketplace: "มาร์เก็ตเพลส",
};

/** Order section titles arrive as "คำสั่งซื้อ <id> › การจัดส่ง"; under an order heading only the last part is shown. */
export function sectionHeading(title: string): string {
  return title.split("›").pop()?.trim() || title;
}

export const SALES_CHANNELS: SalesChannel[] = ["line", "website", "marketplace"];

/** "ทางเว็บไซต์", "ทาง LINE" (a space before Latin script reads better in Thai). */
export const SALES_CHANNEL_VIA: Record<SalesChannel, string> = {
  website: "ทางเว็บไซต์",
  line: "ทาง LINE",
  marketplace: "ทางมาร์เก็ตเพลส",
};

export const PII_LABEL: Record<PiiType, string> = {
  name: "ชื่อ",
  phone: "เบอร์โทร",
  national_id: "เลขบัตรประชาชน",
  email: "อีเมล",
  bank_account: "เลขบัญชีธนาคาร",
  address: "ที่อยู่",
};

export const ANSWER_STATUS_LABEL: Record<AnswerStatus, string> = {
  answered: "ตอบได้",
  not_found: "ไม่พบข้อมูล",
};

export const CANDIDATE_STATUS_LABEL: Record<CandidateStatus, string> = {
  pending: "รอตรวจ",
  approved: "อนุมัติแล้ว",
  rejected: "ปฏิเสธแล้ว",
};

export const CANDIDATE_STATUSES: CandidateStatus[] = ["pending", "approved", "rejected"];

export const SEARCH_MODE_LABEL: Record<SearchMode, string> = {
  hybrid: "ไฮบริด",
  vector: "เวกเตอร์",
  keyword: "คีย์เวิร์ด",
};

const EVAL_CATEGORY_LABEL: Record<string, string> = {
  product: "สินค้า",
  policy: "นโยบายร้าน",
  faq: "FAQ",
  order_specific: "เฉพาะคำสั่งซื้อ",
  cross_order_trap: "กับดักข้ามคำสั่งซื้อ",
  chat_knowledge: "ความรู้จากแชท",
  not_found: "ไม่มีในฐานความรู้",
  pii_in_question: "มีข้อมูลส่วนตัวในข้อความ",
};

export function evalCategoryLabel(category: string): string {
  return EVAL_CATEGORY_LABEL[category] ?? category;
}

const FAILURE_REASON_LABEL: Record<string, string> = {
  missing_fact: "คำตอบขาดข้อเท็จจริงที่ต้องมี",
  leaked_value: "คำตอบมีข้อความต้องห้าม",
  expected_not_found: "ควรตอบว่าไม่พบข้อมูล แต่ระบบตอบ",
  unexpected_not_found: "ตอบว่าไม่พบข้อมูล ทั้งที่ฐานความรู้มีคำตอบ",
  citation_unverified: "มีอ้างอิงที่ตรวจข้อความไม่ผ่าน",
  relevant_not_retrieved: "ค้นไม่เจอแหล่งข้อมูลที่ถูกต้องในอันดับต้น",
  answer_error: "ระบบตอบคำถามนี้ไม่สำเร็จระหว่างทดสอบ",
  reply_style: "คำตอบยังไม่พร้อมส่งลูกค้า",
};

// Details of `reply_style: <check>` (ARCHITECTURE.md › Reply style).
const REPLY_STYLE_CHECK_LABEL: Record<string, string> = {
  no_polite_particle: "ไม่มีคำลงท้ายสุภาพ (ค่ะ/คะ/ครับ)",
  source_marker: "มีรหัสแหล่งข้อมูลหรือคำว่าฐานความรู้",
  internal_marker: "มีข้อมูลภายใน เช่น Slack หรือรหัสความเร่งด่วน",
  too_long: "ยาวเกิน 700 ตัวอักษร",
  wrong_particle: "ใช้คำลงท้ายไม่ตรงรูปแบบ (ต้องเป็น ค่ะ/คะ)",
};

/** Eval failure reasons arrive as "code" or "code: detail"; show the Thai label, then the detail. */
export function failureReasonLabel(reason: string): string {
  const at = reason.indexOf(":");
  const code = (at === -1 ? reason : reason.slice(0, at)).trim();
  const detail = at === -1 ? "" : reason.slice(at + 1).trim();
  const label = FAILURE_REASON_LABEL[code];
  if (!label) return reason;
  if (!detail) return label;
  return `${label}: ${code === "reply_style" ? (REPLY_STYLE_CHECK_LABEL[detail] ?? detail) : detail}`;
}
