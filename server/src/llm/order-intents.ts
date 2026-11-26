import { ORDER_FIELD_LABELS as F } from "../orders/render-order.js";
import type { ContextSource } from "./llm.types.js";

/**
 * Facts a shopper asks about their own order, mapped to the order's rendered lines. Token overlap
 * cannot link "ของจะมาถึงประมาณวันไหน" to "กำหนดถึงโดยประมาณ: 31 ต.ค. 2569", but an order is structured
 * data, so the extractive answer model answers such questions by field (docs/ARCHITECTURE.md ›
 * Answering). Each intent is written from the order schema and common shopper phrasing.
 */
export interface OrderFieldIntent {
  name: string;
  /** Shopper phrasing that asks for this fact. */
  asks: RegExp;
  /** Labels of the order's "label: value" lines that state it, most direct first. */
  fields: readonly string[];
  /** Free-text order lines (notes, timeline events) that state it. */
  mentions?: RegExp;
}

const WHEN = "(?:วันไหน|วันที่เท่าไ|เมื่อไ|กี่วัน|กี่โมง|ตอนไหน)";
const HOW_MUCH = "(?:เท่าไ|กี่บาท)";

export const ORDER_FIELD_INTENTS: readonly OrderFieldIntent[] = [
  {
    name: "delivery_date",
    asks: new RegExp(
      `ถึง(?:มือ)?(?:ประมาณ)?\\s*${WHEN}|(?:ได้(?:รับ)?|มาส่ง|ส่งมา)(?:ของ|พัสดุ|สินค้า)?.{0,10}${WHEN}|ส่ง(?:ของ|ให้)?.{0,6}${WHEN}|มา${WHEN}`,
    ),
    fields: [F.estimatedDelivery, F.deliveredAt],
    mentions: /คาดว่าจะ(?:จัด)?(?:ส่ง|ถึง)|จะ(?:จัด)?ส่งภายใน/,
  },
  {
    name: "tracking_number",
    asks: /เลข(?:พัสดุ|แทร็ก|ติดตาม)|tracking|แทร็ก|เช็ก(?:สถานะ)?พัสดุ/i,
    fields: [F.trackingNumber],
    mentions: /เลขพัสดุ/,
  },
  {
    name: "pay_by",
    asks: /(?:โอน|จ่าย|ชำระ)(?:เงิน)?.{0,12}(?:วันไหน|วันที่เท่าไ|กี่โมง|เมื่อไ|ทัน(?:ไหม|มั้ย))|หมดเวลา(?:ชำระ|จ่าย|โอน)/,
    fields: [F.payBy, F.paymentStatus],
  },
  {
    name: "payment_received",
    asks: /(?:โอน|จ่าย|ชำระ)(?:เงิน)?(?:ไป)?แล้ว.{0,12}(?:เข้า|ได้รับ|ยืนยัน)?.{0,6}(?:หรือยัง|ไหม|มั้ย)/,
    fields: [F.paymentStatus, F.paidAt],
  },
  {
    name: "payment_method",
    asks: /(?:จ่าย|ชำระ)(?:เงิน)?(?:ด้วย|ผ่าน|แบบ)(?:อะไร|ช่องทางไหน)|ช่องทาง(?:การ)?(?:ชำระ|จ่าย)/,
    fields: [F.paymentMethod],
  },
  {
    name: "refund_amount",
    asks: new RegExp(
      `(?:คืน(?:เงิน)?|เงินคืน)(?:ให้)?(?:ไป)?.{0,10}(?:${HOW_MUCH}|ไม่ครบ|ครบ(?:ไหม|มั้ย|หรือ))|${HOW_MUCH}.{0,10}คืน`,
    ),
    fields: [F.refundAmount],
    mentions: /คืนเงิน.{0,30}\d|ไม่(?:รวม|คืน)ค่า(?:จัด)?ส่ง/,
  },
  {
    name: "refund_date",
    asks: new RegExp(
      `(?:เงิน(?:คืน)?|คืนเงิน)(?:จะ)?.{0,10}(?:เข้า|ได้|ถึง|คืน).{0,10}${WHEN}|(?:คืนเงิน|ได้เงินคืน)(?:ให้)?${WHEN}`,
    ),
    fields: [F.refundedAt, F.refundPending],
    mentions: /เงินคืนเข้า|คืนเงิน.{0,20}ภายใน/,
  },
  {
    name: "total_to_pay",
    asks: new RegExp(
      `ยอด(?:ที่)?(?:ต้อง)?(?:จ่าย|ชำระ|โอน)?(?:ทั้งหมด|รวม)?.{0,6}${HOW_MUCH}|(?:จ่าย|ชำระ|โอน)(?:เงิน)?(?:ทั้งหมด|รวม)${HOW_MUCH}|ยอดรวม|ราคารวม`,
    ),
    fields: [F.total, F.discount],
  },
  {
    name: "destination",
    asks: /จังหวัด(?:ไหน|อะไร)|ส่งไป(?:ที่)?(?:ไหน|จังหวัด)|ปลายทาง(?:ที่)?(?:ไหน|จังหวัด|คือ)/,
    fields: [F.province],
  },
  {
    name: "shipping_fee",
    asks: /(?:ค่า(?:จัด)?ส่ง|ส่งฟรี).{0,25}(?:ทำไม|เพราะ|เพิ่ม|เท่าไ|กี่บาท|ยังไง|ไหม|มั้ย)|(?:ทำไม|ยังไง).{0,25}(?:ค่า(?:จัด)?ส่ง|ส่งฟรี)/,
    fields: [F.shippingFee, F.surcharge, F.paymentFee],
    mentions: /ค่า(?:จัด)?ส่ง|ส่งฟรี|พื้นที่ห่างไกล|ชิ้นใหญ่/,
  },
  {
    name: "status",
    asks: /สถานะ|ถึงไหนแล้ว|ไปถึงไหน|(?:ส่ง|ถึง)(?:ของ)?(?:แล้ว)?หรือยัง|ได้รับ(?:แล้ว)?หรือยัง/,
    fields: [F.status, F.deliveredAt],
  },
  {
    name: "delivery_problem",
    asks: /(?:ทำไม|ยังไม่).{0,25}(?<!ค่า|ค่าจัด)(?:ส่ง(?!ฟรี)|ถึง|ได้รับ)|ส่งไม่สำเร็จ|ไม่เจอ(?:ใคร|คน)|ไม่มีคน(?:รับ|อยู่)|ตีกลับ|กลับ(?:ไป)?(?:ที่)?ร้าน/,
    fields: [F.status],
    mentions: /นำจ่ายไม่สำเร็จ|ไม่ครบ|ไม่พบ|ตีกลับ|ไม่มีผู้รับ|ปฏิเสธ|ล่าช้า/,
  },
  {
    name: "amount_owed",
    asks: /ต้อง(?:จ่าย|ชำระ|โอน)(?:เงิน)?(?:อะไร|เพิ่ม)?(?:อีก)?(?:ไหม|มั้ย|หรือเปล่า|ด้วย)|เสียเงิน(?:เพิ่ม)?(?:ไหม|มั้ย)|มีค่าใช้จ่าย/,
    fields: [],
    mentions: /ยอดต้องชำระ|ค่าใช้จ่าย|ไม่ต้อง(?:ชำระ|จ่าย)|ผู้ชำระ/,
  },
  {
    name: "pickup",
    asks: /รับ(?:ของ|พัสดุ)?(?:ได้)?.{0,6}(?:ที่ไหน|ถึงวันไหน|ถึงเมื่อไ|ภายใน)|(?:พัสดุ|ของ)(?:อยู่)?(?:ที่)?ไหน|ตอนนี้(?:อยู่)?(?:ที่)?ไหน/,
    fields: [],
    mentions: /รอรับ|รับได้ถึง|สาขา|เก็บไว้ที่/,
  },
  {
    name: "return_deadline",
    asks: new RegExp(`ส่ง(?:ของ|สินค้า)?(?:กลับ|คืน)(?:มา)?(?:ให้)?(?:ร้าน)?.{0,8}(?:ภายใน|${WHEN})`),
    fields: [],
    mentions: /คืนภายใน|ส่ง(?:สินค้า)?คืน/,
  },
];

/** "ทำไม…": the shopper wants the reason, which an order's notes state; its fields only show the result. */
const ASKS_WHY = /ทำไม|เพราะ|สาเหตุ/;
/** Lines one intent may contribute: the most direct field, and one supporting note. */
const MAX_LINES_PER_INTENT = 2;
/** Lines one answer may hold from all intents together (the reply length cap applies after). */
export const MAX_ORDER_ANSWER_LINES = 4;

/** One quotable line of a chosen order's sections. */
export interface OrderLine {
  source: ContextSource;
  sentence: string;
}

/** The intents a question asks, in the order the question asks them. */
export function intentsAskedBy(question: string): OrderFieldIntent[] {
  return ORDER_FIELD_INTENTS.flatMap((intent) => {
    const match = intent.asks.exec(question);
    return match ? [{ intent, at: match.index }] : [];
  })
    .sort((left, right) => left.at - right.at)
    .map((entry) => entry.intent);
}

/**
 * The chosen order's lines that answer the question by field, or [] when the question asks no
 * order fact (or the order holds none of the facts it asks). Never called without an order.
 */
export function orderLinesFor(question: string, lines: OrderLine[]): OrderLine[] {
  const picked: OrderLine[] = [];
  const whyFirst = ASKS_WHY.test(question);
  for (const intent of intentsAskedBy(question)) {
    const fieldLines = intent.fields.flatMap((label) => lines.filter((line) => line.sentence.startsWith(label)));
    const mentionLines = intent.mentions ? lines.filter((line) => isFreeText(line) && intent.mentions?.test(line.sentence)) : [];
    const ordered = whyFirst ? [...mentionLines, ...fieldLines] : [...fieldLines, ...mentionLines];
    const fresh = ordered.filter((line) => !picked.some((chosen) => chosen.sentence === line.sentence));
    picked.push(...dedupe(fresh).slice(0, MAX_LINES_PER_INTENT));
  }
  return picked.slice(0, MAX_ORDER_ANSWER_LINES);
}

/** Notes and timeline events are free text; the other sections hold "label: value" fields. */
function isFreeText(line: OrderLine): boolean {
  return /#(?:notes|timeline)$/.test(line.source.sourceRef);
}

function dedupe(lines: OrderLine[]): OrderLine[] {
  return lines.filter((line, index) => lines.findIndex((other) => other.sentence === line.sentence) === index);
}
