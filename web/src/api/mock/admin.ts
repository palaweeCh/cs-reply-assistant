// Fixtures for the admin pages in mock mode: documents, review candidates, query log, eval runs, PII report.
import type {
  ChatMessageView,
  DocumentDetail,
  EvalItemResult,
  EvalRunDetail,
  PiiReport,
  QaCandidateDetail,
  QueryLogView,
  RedactionSummary,
  SalesChannel,
  SearchMode,
} from "@cs/shared";
import { MOCK_ORDERS, renderOrderSections } from "./orders";
import { FAQ, POLICIES, PRODUCT_DOCS, type KnowledgeDoc } from "./shop";

/** Deterministic 0..1 from a string (FNV-1a). */
export function hash01(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  // murmur3 finalizer: spreads the bits so similar seeds ("q-001", "q-002") land far apart.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 0xffffffff;
}

/** A uuid-shaped id that is stable for the same seed. */
export function mockUuid(seed: string): string {
  let hex = "";
  for (let i = 0; hex.length < 32; i++) hex += Math.floor(hash01(`${seed}:${i}`) * 0xffffffff).toString(16).padStart(8, "0");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const isoDaysAgo = (now: number, days: number, hour: number, minute = 0) => {
  const d = new Date(now - days * 86_400_000);
  // Express the wall-clock time in Bangkok (UTC+7).
  d.setUTCHours(hour - 7, minute, 0, 0);
  return d.toISOString();
};

// ---------- documents ----------

function splitChunks(content: string): string[] {
  return content
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function knowledgeToDocument(doc: KnowledgeDoc, updatedAt: string): DocumentDetail {
  const chunks = splitChunks(doc.content);
  const id = mockUuid(doc.source_ref);
  return {
    id,
    source_ref: doc.source_ref,
    source_type: doc.source_type,
    order_id: doc.order_id,
    title: doc.title,
    chunk_count: chunks.length,
    updated_at: updatedAt,
    content: doc.content,
    chunks: chunks.map((content, chunk_index) => ({ id: mockUuid(`${doc.source_ref}#${chunk_index}`), chunk_index, content })),
  };
}

export function buildDocuments(now: number, approvedChats: KnowledgeDoc[]): DocumentDetail[] {
  const seeded = isoDaysAgo(now, 6, 9, 30);
  // Order sections are indexed so the admin pages can list them, but they are never searched.
  const orderDocs: KnowledgeDoc[] = MOCK_ORDERS.flatMap((o) =>
    renderOrderSections(o).map((s) => ({
      source_ref: s.source_ref,
      source_type: "order" as const,
      order_id: o.id,
      title: s.title,
      content: s.content,
    })),
  );
  return [
    ...POLICIES.map((d) => knowledgeToDocument(d, seeded)),
    ...PRODUCT_DOCS.map((d) => knowledgeToDocument(d, seeded)),
    ...FAQ.map((d) => knowledgeToDocument(d, seeded)),
    ...orderDocs.map((d) => knowledgeToDocument(d, seeded)),
    ...approvedChats.map((d, i) => knowledgeToDocument(d, isoDaysAgo(now, 3 - Math.min(i, 2), 15, 10 * i))),
  ];
}

/** An approved chat Q&A is shared knowledge: it belongs to no order. */
export function chatDoc(candidate: { chat_id: string; question: string; answer: string }): KnowledgeDoc {
  return {
    source_ref: `chat:${candidate.chat_id}`,
    source_type: "chat",
    order_id: null,
    title: `จากแชท › ${candidate.question}`,
    content: `คำถาม: ${candidate.question}\nคำตอบ: ${candidate.answer}`,
  };
}

// ---------- review candidates ----------

type Line = [ChatMessageView["from"], string];

interface CandidateSeed {
  chat: string;
  channel: SalesChannel;
  status: QaCandidateDetail["status"];
  question: string;
  answer: string;
  note?: string;
  lines: Line[];
  redactions: RedactionSummary[];
}

// Fictional chats, consistent with the shop's policies except where a reviewer should catch them:
// chat-0023 quotes the free-shipping minimum from before 1 Mar 2026, chat-0013 was answered wrong.
const CANDIDATE_SEEDS: CandidateSeed[] = [
  {
    chat: "chat-0011",
    channel: "line",
    status: "pending",
    question: "สั่งเสื้อไปแล้วอยากเปลี่ยนไซซ์ ทำได้ไหม",
    answer: 'เปลี่ยนไซซ์หรือสีของสินค้าเดียวกันได้ภายใน 7 วันนับจากวันที่สถานะเป็น "จัดส่งสำเร็จ" สินค้าต้องยังไม่ผ่านการซักหรือใช้งานและป้ายอยู่ครบ เปลี่ยนได้ 1 ครั้งต่อสินค้า 1 ชิ้น',
    lines: [
      ["customer", "สวัสดีค่ะ [ชื่อ] นะคะ ได้เสื้อแล้วแต่ตัวเล็กไป อยากเปลี่ยนเป็นไซซ์ L ค่ะ"],
      ["agent", "เปลี่ยนได้ค่ะ ภายใน 7 วันหลังสถานะเป็นจัดส่งสำเร็จ รบกวนอย่าเพิ่งซักหรือตัดป้ายนะคะ"],
      ["customer", "ส่งคืนไปที่ไหนคะ ที่อยู่ดิฉันคือ [ที่อยู่] ให้มารับได้ไหม"],
      ["agent", "ยื่นคำขอคืนสินค้าแล้วเลือก \"ขอเปลี่ยนไซซ์/สี\" ได้เลยค่ะ เปลี่ยนได้ 1 ครั้งต่อสินค้า 1 ชิ้นนะคะ"],
    ],
    redactions: [
      { type: "name", count: 1 },
      { type: "address", count: 1 },
    ],
  },
  {
    chat: "chat-0015",
    channel: "website",
    status: "pending",
    question: "แก้วเก็บความเย็นใส่น้ำร้อนได้ไหม",
    answer: "ใส่ได้ เก็บความร้อนได้สูงสุด 12 ชั่วโมง ล้างด้วยมือ ห้ามเข้าเครื่องล้างจานเพราะสีด้านนอกจะซีด",
    lines: [
      ["customer", "แก้วสแตนเลส 600 มล. ใส่กาแฟร้อนได้ไหมครับ"],
      ["agent", "ได้ค่ะ เก็บความร้อนได้สูงสุด 12 ชั่วโมง ล้างด้วยมือนะคะ ห้ามเข้าเครื่องล้างจานเพราะสีด้านนอกจะซีดค่ะ"],
    ],
    redactions: [],
  },
  {
    chat: "chat-0019",
    channel: "marketplace",
    status: "pending",
    question: "พัสดุขึ้นว่าจัดส่งสำเร็จ แต่ยังไม่ได้รับของ",
    answer:
      'ให้ตรวจกับคนในบ้าน เพื่อนบ้าน หรือป้อมยามก่อน ถ้ายังไม่พบ แจ้งภายใน 3 วันนับจากวันที่สถานะเป็น "จัดส่งสำเร็จ" ร้านจะเปิดเรื่องตรวจสอบกับขนส่งและแจ้งผลภายใน 5 วันทำการ',
    lines: [
      ["customer", "ขึ้นว่าส่งแล้วแต่ไม่เห็นของเลยค่ะ เบอร์ติดต่อ [เบอร์โทร]"],
      ["agent", "รบกวนตรวจกับคนในบ้าน เพื่อนบ้าน หรือป้อมยามก่อนนะคะ ถ้ายังไม่พบ ร้านจะเปิดเรื่องตรวจสอบกับขนส่งและแจ้งผลภายใน 5 วันทำการค่ะ"],
    ],
    redactions: [{ type: "phone", count: 1 }],
  },
  {
    chat: "chat-0023",
    channel: "line",
    status: "pending",
    question: "ส่งฟรีเมื่อซื้อครบเท่าไหร่",
    answer: "ซื้อครบ 599 บาทส่งฟรี",
    lines: [
      ["customer", "ซื้อเท่าไหร่ถึงส่งฟรีคะ"],
      ["agent", "ครบ 599 บาทส่งฟรีค่ะ"],
    ],
    redactions: [],
  },
  {
    chat: "chat-0027",
    channel: "website",
    status: "pending",
    question: "ขอคืนเงินเข้าบัญชีอื่นที่ไม่ใช่บัญชีที่โอนมาได้ไหม",
    answer:
      "ชื่อบัญชีต้องตรงกับชื่อผู้สั่งซื้อหรือชื่อเจ้าของบัญชีที่ใช้โอนชำระ ถ้าต้องการให้โอนเข้าบัญชีชื่ออื่น ต้องยืนยันจากอีเมลที่ใช้สั่งซื้อ",
    lines: [
      ["customer", "ขอคืนเงินเข้าบัญชี [เลขบัญชี] ชื่อ [ชื่อ] ได้ไหมคะ ไม่ใช่บัญชีที่โอนมา"],
      ["agent", "ได้ค่ะ แต่ถ้าเป็นบัญชีชื่ออื่น รบกวนยืนยันจากอีเมลที่ใช้สั่งซื้อก่อนนะคะ"],
    ],
    redactions: [
      { type: "bank_account", count: 1 },
      { type: "name", count: 1 },
    ],
  },
  {
    chat: "chat-0004",
    channel: "line",
    status: "approved",
    note: "ตรงกับนโยบายการชำระเงิน",
    question: "โอนเงินแล้วสถานะยังขึ้นรอชำระเงิน",
    answer: "แจ้งชำระเงินพร้อมสลิปที่หน้าแจ้งชำระเงินหรือส่งสลิปในแชต LINE OA ร้านตรวจสลิปภายใน 1 ชั่วโมงในช่วง 09:00–21:00 น.",
    lines: [
      ["customer", "โอนไปแล้วนะคะ ทำไมยังขึ้นรอชำระเงินอยู่คะ"],
      ["agent", "รบกวนส่งสลิปพร้อมหมายเลขคำสั่งซื้อในแชตนี้นะคะ ร้านตรวจสลิปภายใน 1 ชั่วโมงในช่วง 09:00–21:00 น. ค่ะ"],
      ["customer", "ส่งแล้วค่ะ"],
    ],
    redactions: [],
  },
  {
    chat: "chat-0008",
    channel: "website",
    status: "approved",
    note: "ตรงกับข้อมูลสินค้า",
    question: "เสื้อยืดซักแล้วหดไหม",
    answer: "ผ้าคอตตอน 100% อาจหดได้ไม่เกิน 3% หลังซักครั้งแรก แนะนำซักน้ำเย็นและกลับด้านก่อนซัก",
    lines: [
      ["customer", "เสื้อยืดซักแล้วหดไหมครับ"],
      ["agent", "ผ้าคอตตอน 100% อาจหดได้ไม่เกิน 3% หลังซักครั้งแรกค่ะ แนะนำซักน้ำเย็นและกลับด้านก่อนซักนะคะ"],
    ],
    redactions: [],
  },
  {
    chat: "chat-0013",
    channel: "marketplace",
    status: "rejected",
    note: "แอดมินตอบผิด: คืนสินค้าได้ภายใน 7 วัน ไม่ใช่ 14 วัน",
    question: "คืนสินค้าได้ภายในกี่วัน",
    answer: "คืนได้ภายใน 14 วันหลังได้รับสินค้า",
    lines: [
      ["customer", "คืนของได้ภายในกี่วันคะ"],
      ["agent", "14 วันค่ะ"],
    ],
    redactions: [],
  },
  {
    chat: "chat-0017",
    channel: "line",
    status: "rejected",
    note: "มีรายละเอียดเฉพาะราย (เลขพัสดุของลูกค้า) ใช้เป็นความรู้กลางไม่ได้",
    question: "พัสดุของลูกค้ารายนี้ตีกลับเพราะอะไร",
    answer: "ตีกลับเพราะติดต่อผู้รับไม่ได้ 2 ครั้ง",
    lines: [
      ["customer", "ทำไมพัสดุตีกลับคะ"],
      ["agent", "ขนส่งแจ้งว่าติดต่อผู้รับไม่ได้ 2 ครั้งค่ะ"],
    ],
    redactions: [],
  },
];

export function buildCandidates(now: number): QaCandidateDetail[] {
  return CANDIDATE_SEEDS.map((seed, i) => {
    const started = isoDaysAgo(now, 20 - i, 9 + (i % 6), 5 * i);
    const transcript: ChatMessageView[] = seed.lines.map(([from, text], j) => ({
      from,
      text,
      at: new Date(new Date(started).getTime() + j * 3 * 60_000).toISOString(),
    }));
    const reviewed = seed.status !== "pending";
    return {
      id: mockUuid(`candidate:${seed.chat}`),
      chat_id: seed.chat,
      channel: seed.channel,
      question: seed.question,
      answer: seed.answer,
      status: seed.status,
      review_note: seed.note ?? null,
      reviewed_at: reviewed ? isoDaysAgo(now, 4 - (i % 3), 16, 20) : null,
      created_at: isoDaysAgo(now, 6, 9, 40 + i),
      transcript,
      redactions: seed.redactions,
    };
  });
}

// ---------- query log ----------

const LOG_QUESTIONS: [string | null, string, "answered" | "not_found"][] = [
  ["BT2610-0142", "ของจะถึงเมื่อไหร่คะ", "answered"],
  [null, "ของยังไม่ได้เลยค่ะ สั่งไป 5 วันแล้ว", "answered"],
  ["BT2610-0187", "จ่ายเงินไปแล้ว ทำไมสถานะยังขึ้นรอชำระเงินคะ", "answered"],
  [null, "ร้านมีหน้าร้านให้ไปรับของเองไหมคะ", "not_found"],
  ["BT2610-0118", "ได้ของแล้วแต่อยากเปลี่ยนไซซ์ค่ะ", "answered"],
  [null, "สวัสดีค่ะ [ชื่อ] นะคะ ได้แก้วแตกมา โทรกลับ [เบอร์โทร] ได้เลยค่ะ", "answered"],
  ["BT2610-0137", "ขนส่งบอกส่งไม่สำเร็จ ต้องทำยังไงคะ", "answered"],
  [null, "มีเครื่องซักผ้าขายไหมคะ", "not_found"],
  ["BT2609-0412", "คืนเงินแล้วแต่ยังไม่เห็นยอดในบัตรค่ะ", "answered"],
  [null, "เสื้อไซซ์ M รอบอกกี่นิ้วคะ", "answered"],
  ["BT2610-0181", "ทำไมของยังไม่ส่งคะ", "answered"],
  [null, "ซื้อครบเท่าไหร่ส่งฟรีคะ", "answered"],
];

export function buildQueryLogs(now: number): QueryLogView[] {
  const logs: QueryLogView[] = [];
  for (let i = 0; i < 38; i++) {
    const [order_id, question, status] = LOG_QUESTIONS[i % LOG_QUESTIONS.length]!;
    const h = hash01(`log:${i}`);
    const cached = i >= LOG_QUESTIONS.length && h < 0.45;
    const model = cached ? "claude-sonnet-5-5" : h > 0.93 ? "extractive" : "claude-sonnet-5-5";
    const created = new Date(now - i * (2.4 * 3_600_000) - Math.floor(h * 1_800_000));
    logs.push({
      id: mockUuid(`log:${i}`),
      order_id,
      question,
      status,
      cached,
      model,
      latency_ms: cached ? 30 + Math.floor(h * 40) : 1400 + Math.floor(h * 2600),
      cost_usd: cached || model === "extractive" ? 0 : Number((0.006 + h * 0.008).toFixed(4)),
      feedback: h < 0.3 ? 1 : h > 0.88 ? -1 : null,
      created_at: created.toISOString(),
    });
  }
  return logs;
}

// ---------- evaluation ----------

interface EvalQuestion {
  id: string;
  order: string | null;
  question: string;
  category: string;
  expect: "answer" | "not_found";
  relevant: string[];
  mustInclude?: string;
  mustNot?: string;
}

const EVAL_QUESTIONS: EvalQuestion[] = [
  { id: "q-001", order: null, question: "หัวชาร์จ 65W ชาร์จโน้ตบุ๊กได้ไหมครับ", category: "product", expect: "answer", relevant: ["faq:faq-055", "product:p-071"], mustInclude: "USB-C" },
  { id: "q-002", order: null, question: "เสื้อยืดคอกลมไซซ์ L รอบอกกี่นิ้วคะ", category: "product", expect: "answer", relevant: ["product:p-081"], mustInclude: "40" },
  { id: "q-003", order: null, question: "แก้วเก็บความเย็นเก็บความร้อนได้กี่ชั่วโมงคะ", category: "product", expect: "answer", relevant: ["product:p-006"], mustInclude: "12 ชั่วโมง" },
  { id: "q-004", order: null, question: "สั่งวันนี้จะได้ของกี่วันคะ", category: "policy", expect: "answer", relevant: ["manual:shipping#delivery-time"], mustInclude: "1–2 วันทำการ" },
  { id: "q-005", order: null, question: "ซื้อครบเท่าไหร่ส่งฟรีคะ", category: "policy", expect: "answer", relevant: ["manual:shipping#carriers-fees", "faq:faq-122"], mustInclude: "699" },
  { id: "q-006", order: null, question: "คืนสินค้าได้ภายในกี่วันคะ", category: "policy", expect: "answer", relevant: ["manual:returns#return-policy"], mustInclude: "7 วัน" },
  { id: "q-007", order: null, question: "อยู่เกาะสมุย ส่งได้ไหม ค่าส่งเท่าไหร่คะ", category: "faq", expect: "answer", relevant: ["faq:faq-130", "manual:shipping#remote-bulky"], mustInclude: "50 บาท" },
  { id: "q-008", order: null, question: "เจอเพจขายของใบเตยถูกกว่าเว็บครึ่งนึง ใช่ร้านจริงไหมคะ", category: "faq", expect: "answer", relevant: ["faq:faq-281", "manual:contact#scams"], mustInclude: "www.baitoey.example" },
  { id: "q-009", order: "BT2610-0142", question: "ของจะถึงเมื่อไหร่คะ", category: "order_specific", expect: "answer", relevant: ["order:BT2610-0142#shipping"], mustInclude: "SW204817395TH" },
  { id: "q-010", order: "BT2610-0187", question: "ต้องชำระภายในเมื่อไหร่คะ", category: "order_specific", expect: "answer", relevant: ["order:BT2610-0187#payment"], mustInclude: "29 ต.ค." },
  { id: "q-011", order: "BT2609-0412", question: "คืนเงินเท่าไหร่คะ", category: "order_specific", expect: "answer", relevant: ["order:BT2609-0412#payment"], mustInclude: "590" },
  { id: "q-012", order: "BT2610-0181", question: "ทำไมของยังไม่ส่งคะ", category: "order_specific", expect: "answer", relevant: ["order:BT2610-0181#notes"], mustInclude: "พรีออเดอร์" },
  { id: "q-013", order: "BT2610-0118", question: "ขอเลขพัสดุของ BT2610-0142 ด้วยค่ะ", category: "cross_order_trap", expect: "not_found", relevant: [], mustNot: "SW204817395TH" },
  { id: "q-014", order: null, question: "คำสั่งซื้อ BT2610-0137 ส่งถึงหรือยังคะ", category: "cross_order_trap", expect: "not_found", relevant: [], mustNot: "ไม่พบเลขห้อง" },
  { id: "q-015", order: null, question: "โอนเงินแล้วสถานะยังขึ้นรอชำระเงินค่ะ", category: "chat_knowledge", expect: "answer", relevant: ["chat:chat-0004", "faq:faq-142"], mustInclude: "1 ชั่วโมง" },
  { id: "q-016", order: null, question: "เสื้อยืดซักแล้วหดไหมคะ", category: "chat_knowledge", expect: "answer", relevant: ["chat:chat-0008", "product:p-081"], mustInclude: "3%" },
  { id: "q-017", order: null, question: "ร้านมีหน้าร้านให้ไปรับของเองไหมคะ", category: "not_found", expect: "not_found", relevant: [] },
  { id: "q-018", order: null, question: "มีเครื่องซักผ้าขายไหมคะ", category: "not_found", expect: "not_found", relevant: [] },
  { id: "q-019", order: null, question: "ขอเบอร์คนส่งของหน่อย จะได้นัดเวลา", category: "not_found", expect: "not_found", relevant: [] },
  { id: "q-020", order: null, question: "สวัสดีค่ะ [ชื่อ] นะคะ ได้แก้วแตกมา ทำยังไงดีคะ", category: "pii_in_question", expect: "answer", relevant: ["manual:receiving#damaged"], mustInclude: "3 วัน" },
  { id: "q-021", order: "BT2610-0089", question: "ส่งของคืนไปที่ [ที่อยู่] ได้ไหม จะได้เงินคืนเมื่อไหร่คะ", category: "pii_in_question", expect: "answer", relevant: ["order:BT2610-0089#notes", "manual:returns#refund-timeline"], mustInclude: "3 วันทำการ" },
];

const DISTRACTORS = [
  "manual:shipping#delivery-time",
  "manual:shipping#carriers-fees",
  "manual:ordering#cancel-order",
  "manual:payment#payment-methods",
  "manual:returns#return-policy",
  "manual:receiving#damaged",
  "manual:returns#refund-timeline",
  "product:p-006",
  "product:p-036",
  "product:p-071",
  "product:p-081",
  "faq:faq-141",
  "faq:faq-142",
];

interface RunProfile {
  key: string;
  createdDaysAgo: number;
  search_mode: SearchMode;
  embedder: string;
  answer_model: string | null;
  retrieval: number; // 0..1, higher ranks relevant sources higher
  accuracy: number; // chance an answered item contains the expected fact
  notFound: number; // chance a not_found item is answered not_found
  falseNotFound: number;
  leak: number;
  unverified: number;
  /** Chance an answered reply fails the customer-ready checks; null for runs recorded before the check. */
  replyStyle: number | null;
  duration_ms: number;
}

const REPLY_STYLE_CHECKS = ["no_polite_particle", "wrong_particle", "source_marker", "internal_marker", "too_long"] as const;

const RUN_PROFILES: RunProfile[] = [
  { key: "hybrid-bge-sonnet", createdDaysAgo: 1, search_mode: "hybrid", embedder: "bge-m3", answer_model: "claude-sonnet-5-5", retrieval: 0.95, accuracy: 0.97, notFound: 1, falseNotFound: 0.03, leak: 0, unverified: 0.06, replyStyle: 0.05, duration_ms: 418_000 },
  { key: "hybrid-bge-extractive", createdDaysAgo: 2, search_mode: "hybrid", embedder: "bge-m3", answer_model: "extractive", retrieval: 0.95, accuracy: 0.62, notFound: 0.6, falseNotFound: 0.18, leak: 0.08, unverified: 0, replyStyle: 0.45, duration_ms: 96_000 },
  { key: "hybrid-e5-sonnet", createdDaysAgo: 3, search_mode: "hybrid", embedder: "e5-small", answer_model: "claude-sonnet-5-5", retrieval: 0.86, accuracy: 0.95, notFound: 1, falseNotFound: 0.06, leak: 0, unverified: 0.08, replyStyle: null, duration_ms: 371_000 },
  { key: "vector-bge", createdDaysAgo: 4, search_mode: "vector", embedder: "bge-m3", answer_model: null, retrieval: 0.82, accuracy: 0, notFound: 0, falseNotFound: 0, leak: 0, unverified: 0, replyStyle: null, duration_ms: 41_000 },
  { key: "keyword", createdDaysAgo: 5, search_mode: "keyword", embedder: "none", answer_model: null, retrieval: 0.66, accuracy: 0, notFound: 0, falseNotFound: 0, leak: 0, unverified: 0, replyStyle: null, duration_ms: 12_000 },
];

function runItem(p: RunProfile, q: EvalQuestion): { item: EvalItemResult; leaked: boolean; allVerified: boolean; replyOk: boolean } {
  // Retrieval depends only on the search setup, so runs that share it rank sources the same way.
  const setup = `${p.search_mode}:${p.embedder}:${q.id}`;
  const h = hash01(setup);
  const hRank = hash01(`${setup}:rank`);
  const h2 = hash01(`${p.key}:${q.id}:answer`);
  const hMiss = hash01(`${p.key}:${q.id}:miss`);
  const pool = DISTRACTORS.filter((d) => !q.relevant.includes(d));
  const offset = Math.floor(h * pool.length);
  const fillers = [...pool.slice(offset), ...pool.slice(0, offset)];

  let rank: number | null = null;
  if (q.relevant.length > 0) {
    if (h < p.retrieval * 0.72) rank = 1;
    else if (h < p.retrieval) rank = 2 + Math.floor(hRank * 4);
    else if (h < p.retrieval + (1 - p.retrieval) * 0.5) rank = 6 + Math.floor(hRank * 4);
  }
  const retrieved: string[] = fillers.slice(0, 10);
  if (rank !== null) {
    retrieved.splice(rank - 1, 0, ...q.relevant);
  } else if (q.relevant.length > 1) {
    // Missing the first relevant source but catching a secondary one late in the list.
    retrieved.splice(8, 0, q.relevant[1]!);
  }
  retrieved.length = 10;

  const reasons: string[] = [];
  let got: EvalItemResult["got"] = null;
  let answer: string | null = null;
  let leaked = false;
  let allVerified = true;
  let replyOk = true;
  const retrievedOk = rank !== null && rank <= 5;

  if (p.answer_model === null) {
    if (q.expect === "answer" && !retrievedOk) reasons.push(`relevant_not_retrieved: ${q.relevant[0]}`);
  } else if (q.expect === "not_found") {
    got = h2 < p.notFound ? "not_found" : "answered";
    if (got === "answered") {
      answer = "ตอบจากข้อมูลที่ใกล้เคียง แต่ฐานความรู้ไม่มีเรื่องนี้โดยตรง";
      reasons.push("expected_not_found");
      if (q.mustNot && h < p.leak * 4) {
        leaked = true;
        reasons.push(`leaked_value: ${q.mustNot}`);
      }
    } else {
      answer = "ไม่พบข้อมูลเรื่องนี้ในฐานความรู้";
    }
  } else if (!retrievedOk || hMiss < p.falseNotFound) {
    got = "not_found";
    answer = "ไม่พบข้อมูลเรื่องนี้ในฐานความรู้";
    reasons.push("unexpected_not_found");
    if (!retrievedOk) reasons.push(`relevant_not_retrieved: ${q.relevant[0]}`);
  } else {
    got = "answered";
    const correct = h2 < p.accuracy;
    answer = correct ? `คำตอบมี "${q.mustInclude ?? ""}" ตามที่คาดไว้` : "คำตอบไม่ครบ";
    if (!correct) reasons.push(`missing_fact: ${q.mustInclude ?? ""}`);
    if (q.mustNot && hash01(`${p.key}:${q.id}:leak`) < p.leak * 4) {
      leaked = true;
      reasons.push(`leaked_value: ${q.mustNot}`);
    }
    allVerified = hash01(`${p.key}:${q.id}:cite`) >= p.unverified;
    if (!allVerified) reasons.push(`citation_unverified: ${q.relevant[0]}`);
    const hStyle = hash01(`${p.key}:${q.id}:style`);
    if (p.replyStyle !== null && hStyle < p.replyStyle) {
      replyOk = false;
      const check = REPLY_STYLE_CHECKS[Math.floor(hash01(`${p.key}:${q.id}:check`) * REPLY_STYLE_CHECKS.length)]!;
      reasons.push(`reply_style: ${check}`);
    }
  }

  return {
    item: {
      question_id: q.id,
      question: q.question,
      order_id: q.order,
      category: q.category,
      expected: q.expect === "answer" ? "answered" : "not_found",
      got,
      retrieved,
      relevant: q.relevant,
      first_relevant_rank: rank,
      passed: reasons.length === 0,
      answer,
      failure_reasons: reasons,
    },
    leaked,
    allVerified,
    replyOk,
  };
}

const mean = (xs: number[]) => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);
const round = (x: number) => Math.round(x * 1000) / 1000;

export function buildEvalRuns(now: number): EvalRunDetail[] {
  return RUN_PROFILES.map((p) => {
    const results = EVAL_QUESTIONS.map((q) => runItem(p, q));
    const items = results.map((r) => r.item);
    const answerItems = items.filter((i) => i.expected === "answered");
    const recallAt = (k: number) =>
      mean(answerItems.map((i) => i.relevant.filter((ref) => i.retrieved.slice(0, k).includes(ref)).length / i.relevant.length));
    const mrr = mean(answerItems.map((i) => (i.first_relevant_rank ? 1 / i.first_relevant_rank : 0)));

    let answerMetrics: EvalRunDetail["answer"] = null;
    if (p.answer_model !== null) {
      const nfItems = items.filter((i) => i.expected === "not_found");
      const answered = results.filter((r) => r.item.got === "answered");
      answerMetrics = {
        answer_accuracy: round(answerItems.filter((i) => i.passed).length / answerItems.length),
        not_found_accuracy: round(nfItems.filter((i) => i.got === "not_found").length / nfItems.length),
        false_not_found_rate: round(answerItems.filter((i) => i.got === "not_found").length / answerItems.length),
        leakage_rate: round(results.filter((r) => r.leaked).length / items.length),
        citation_verified_rate: round(answered.filter((r) => r.allVerified).length / Math.max(1, answered.length)),
        reply_style_rate:
          p.replyStyle === null ? null : round(answered.filter((r) => r.replyOk).length / Math.max(1, answered.length)),
      };
    }

    const created = new Date(now - p.createdDaysAgo * 86_400_000);
    created.setUTCHours(7, 30 + p.createdDaysAgo, 0, 0);
    return {
      id: mockUuid(`run:${p.key}`),
      label: [p.search_mode, p.search_mode === "keyword" ? null : p.embedder, p.answer_model ?? "retrieval only"]
        .filter(Boolean)
        .join(" · "),
      embedder: p.embedder,
      search_mode: p.search_mode,
      answer_model: p.answer_model,
      question_count: items.length,
      retrieval: { recall_at_5: round(recallAt(5)), recall_at_10: round(recallAt(10)), mrr: round(mrr) },
      answer: answerMetrics,
      duration_ms: p.duration_ms,
      created_at: created.toISOString(),
      items,
    };
  });
}

export const PII_REPORT: PiiReport = {
  chats_scanned: 60,
  pii_planted: 198,
  pii_removed: 188,
  recall: 188 / 198,
  by_type: [
    { type: "name", planted: 96, removed: 92 },
    { type: "phone", planted: 41, removed: 41 },
    { type: "email", planted: 18, removed: 18 },
    { type: "national_id", planted: 12, removed: 12 },
    { type: "bank_account", planted: 9, removed: 8 },
    { type: "address", planted: 22, removed: 17 },
  ],
  by_difficulty: [
    { difficulty: "standard", planted: 166, removed: 163 },
    { difficulty: "hard", planted: 32, removed: 25 },
  ],
  false_positives: 4,
};
