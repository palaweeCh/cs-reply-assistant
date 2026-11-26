// A small keyword "answerer" for mock mode. It imitates the shape of real answers (customer-ready reply,
// cited sources, order scoping); the real system retrieves and generates on the server. Every fact in a
// reply comes from a cited shop document (manual, product, FAQ, approved chat) or the chosen order, and
// every quote is copied from that document word for word, except one paraphrase kept on purpose.
import type { AnswerSource, AnswerStatus } from "@cs/shared";
import { formatDate } from "../../lib/format";
import { ORDER_STATUS_LABEL } from "../../lib/labels";
import { findOrder, renderOrderSections, type MockOrder } from "./orders";
import { FAQ, NOT_FOUND_CS_NOTE, NOT_FOUND_REPLY, POLICIES, PRODUCT_DOCS, type KnowledgeDoc } from "./shop";

export type { KnowledgeDoc } from "./shop";
export { FAQ, NOT_FOUND_CS_NOTE, NOT_FOUND_REPLY, PRODUCT_DOCS, SUGGESTED } from "./shop";
export const MANUAL = POLICIES;

const DAY_MS = 86_400_000;

const compact = (s: string) => s.replace(/\s+/g, "");

function cite(doc: KnowledgeDoc, quote: string): AnswerSource {
  return {
    source_ref: doc.source_ref,
    source_type: doc.source_type,
    title: doc.title,
    order_id: doc.order_id,
    snippet: doc.content,
    quote,
    verified: compact(doc.content).includes(compact(quote)),
  };
}

function citeOrder(order: MockOrder, sectionId: string, quote: string): AnswerSource {
  const section = renderOrderSections(order).find((s) => s.section_id === sectionId);
  if (!section) throw new Error(`unknown section ${sectionId}`);
  return {
    source_ref: section.source_ref,
    source_type: "order",
    title: section.title,
    order_id: order.id,
    snippet: section.content,
    quote,
    verified: compact(section.content).includes(compact(quote)),
  };
}

interface Field {
  /** The whole line, as quoted. */
  line: string;
  /** The text after "<label>: ". */
  value: string;
}

/** A "<label>: <value>" line of an order section, as the server rendered it. */
function field(order: MockOrder, sectionId: string, label: string): Field | undefined {
  const section = renderOrderSections(order).find((s) => s.section_id === sectionId);
  const line = section?.content.split("\n").find((l) => l.startsWith(`${label}:`));
  return line === undefined ? undefined : { line, value: line.slice(label.length + 1).trim() };
}

/** The timeline line of an event, and when it happened as the server wrote it. */
function timelineLine(order: MockOrder, event: string): Field {
  const section = renderOrderSections(order).find((s) => s.section_id === "timeline")!;
  const line = section.content.split("\n").find((l) => l.endsWith(`: ${event}`))!;
  return { line: line.replace(/^- /, ""), value: line.slice(2, line.length - event.length - 2) };
}

/** A note or data sentence closed with the polite particle. */
const politely = (text: string) => `${text}${/[\dA-Za-z.)]$/.test(text) ? " " : ""}ค่ะ`;

interface Draft {
  answer: string;
  sources: AnswerSource[];
}

type Doc = (ref: string) => KnowledgeDoc;
type OptionalDoc = (ref: string) => KnowledgeDoc | undefined;

interface Entry {
  /** Lower-case fragments; the entry with the most hits wins, the earlier entry wins a tie. */
  keywords: string[];
  build(order: MockOrder | undefined, doc: Doc, optional: OptionalDoc): Draft;
}

function notesOf(o: MockOrder): { text: string; sources: AnswerSource[] } {
  return {
    text: o.notes.map((note) => ` ${politely(note)}`).join(""),
    sources: o.notes.map((note) => citeOrder(o, "notes", note)),
  };
}

const statusQuote = (o: MockOrder) => `สถานะคำสั่งซื้อ: ${ORDER_STATUS_LABEL[o.status]}`;

/** How long a refund takes for the way the order was paid (manual › ระยะเวลาคืนเงิน). */
function refundTiming(o: MockOrder | undefined, doc: Doc): { text: string; source: AnswerSource } {
  const policy = doc("manual:returns#refund-timeline");
  if (o?.channel === "marketplace") {
    return { text: "เงินคืนจะคืนผ่านมะปรางมาร์เก็ตตามระยะเวลาของมะปรางมาร์เก็ตค่ะ", source: cite(policy, "ตามระยะเวลาของมะปรางมาร์เก็ต") };
  }
  if (o?.payment.method === "card") {
    return {
      text: "ชำระด้วยบัตรจะคืนเข้าบัตรใบเดิม เงินเข้าบัตรภายใน 7–14 วันทำการตามรอบของผู้ออกบัตรค่ะ",
      source: cite(policy, "ร้านทำรายการภายใน 3 วันทำการ เงินเข้าบัตรภายใน 7–14 วันทำการตามรอบของผู้ออกบัตร"),
    };
  }
  if (o) {
    return {
      text: "ร้านโอนเงินคืนเข้าบัญชีธนาคารภายใน 3 วันทำการหลังได้รับข้อมูลบัญชีค่ะ",
      source: cite(policy, "ภายใน 3 วันทำการหลังได้รับข้อมูลบัญชี"),
    };
  }
  return {
    text: "ชำระด้วยบัตรจะคืนเข้าบัตรใบเดิม เงินเข้าบัตรภายใน 7–14 วันทำการตามรอบของผู้ออกบัตร ส่วนพร้อมเพย์ QR โอนเงิน และเก็บเงินปลายทาง ร้านโอนคืนเข้าบัญชีธนาคารภายใน 3 วันทำการหลังได้รับข้อมูลบัญชีค่ะ",
    source: cite(policy, "ร้านเริ่มคืนเงินเมื่อ (1) อนุมัติการยกเลิกคำสั่งซื้อ หรือ (2) ได้รับและตรวจสินค้าที่คืนแล้ว"),
  };
}

/** What the shopper most often wants to know about their order: where it is and what happens next. */
function orderStatusReply(o: MockOrder, doc: Doc): Draft {
  const notes = notesOf(o);
  switch (o.status) {
    case "awaiting_payment": {
      const payBy = field(o, "payment", "ต้องชำระภายใน")!;
      const howToPay =
        o.payment.method === "bank_transfer"
          ? {
              text: " ถ้าโอนเงินแล้ว รบกวนแจ้งชำระเงินพร้อมสลิปด้วยนะคะ ร้านตรวจสลิปภายใน 1 ชั่วโมงในช่วง 09:00–21:00 น. ค่ะ",
              source: cite(doc("manual:payment#payment-proof"), "ร้านตรวจสลิปภายใน 1 ชั่วโมงในช่วง 09:00–21:00 น. ทุกวัน"),
            }
          : {
              text: " ชำระด้วยพร้อมเพย์ QR ระบบจะยืนยันอัตโนมัติภายในประมาณ 5 นาทีค่ะ",
              source: cite(doc("faq:faq-142"), "พร้อมเพย์ QR ระบบยืนยันอัตโนมัติภายในประมาณ 5 นาที"),
            };
      return {
        answer: `คำสั่งซื้อ ${o.id} ยังรอชำระเงินอยู่ค่ะ รบกวนชำระภายใน ${payBy.value} ไม่เช่นนั้นระบบจะยกเลิกคำสั่งซื้ออัตโนมัติและปล่อยสินค้าคืนสต็อกค่ะ${howToPay.text}`,
        sources: [
          citeOrder(o, "payment", payBy.line),
          cite(doc("manual:payment#payment-deadline"), "ไม่เช่นนั้นระบบจะยกเลิกอัตโนมัติและปล่อยสินค้าคืนสต็อก"),
          howToPay.source,
        ],
      };
    }
    case "paid":
    case "packing": {
      const preorder = o.notes.some((note) => note.includes("พรีออเดอร์"));
      const eta = field(o, "shipping", "กำหนดถึงโดยประมาณ");
      const when = preorder
        ? {
            text: ' คำสั่งซื้อพรีออเดอร์จะอยู่ในสถานะ "ชำระเงินแล้ว" จนกว่าสินค้าเข้าคลัง แล้วจะส่งตามรอบปกติค่ะ',
            source: cite(doc("manual:services#preorder"), 'คำสั่งซื้ออยู่ในสถานะ "ชำระเงินแล้ว" จนกว่าสินค้าเข้าคลัง แล้วจะส่งตามรอบปกติ'),
          }
        : {
            text: " คลังสินค้าทำงานวันจันทร์–เสาร์ คำสั่งซื้อที่ชำระเงินก่อน 13:00 น. จะส่งให้ขนส่งภายในวันเดียวกัน ที่ชำระหลัง 13:00 น. จะส่งในวันทำการถัดไปค่ะ",
            source: cite(doc("manual:shipping#delivery-time"), "คลังทำงานวันจันทร์–เสาร์ คำสั่งซื้อที่ชำระเงินก่อน 13:00 น. ส่งให้ขนส่งภายในวันเดียวกัน"),
          };
      const now = o.status === "paid" ? "ตอนนี้รอคลังสินค้าจัดของค่ะ" : "ตอนนี้คลังสินค้ากำลังแพ็กของค่ะ";
      return {
        answer: `คำสั่งซื้อ ${o.id} ชำระเงินเรียบร้อยแล้ว ${now}${notes.text}${when.text}${
          eta ? ` กำหนดถึงโดยประมาณ ${eta.value} ค่ะ` : ""
        } เลขพัสดุจะแจ้งให้หลังสถานะเปลี่ยนเป็น "จัดส่งแล้ว" ค่ะ`,
        sources: [
          citeOrder(o, "summary", statusQuote(o)),
          ...notes.sources,
          when.source,
          ...(eta ? [citeOrder(o, "shipping", eta.line)] : []),
        ],
      };
    }
    case "shipped": {
      const tracking = field(o, "shipping", "เลขพัสดุ")!;
      const shippedAt = field(o, "shipping", "ส่งพัสดุเมื่อ")!;
      const eta = field(o, "shipping", "กำหนดถึงโดยประมาณ");
      return {
        answer: `คำสั่งซื้อ ${o.id} ส่งพัสดุแล้วเมื่อ ${shippedAt.value} ผ่าน${o.shipping.carrier} เลขพัสดุ ${tracking.value} ค่ะ${
          eta ? ` กำหนดถึงโดยประมาณ ${eta.value} ค่ะ` : ""
        }${notes.text} ติดตามพัสดุได้ที่ www.baitoey.example/track โดยใส่หมายเลขคำสั่งซื้อและเบอร์โทรที่ใช้สั่งค่ะ`,
        sources: [
          citeOrder(o, "shipping", tracking.line),
          cite(doc("manual:shipping#tracking"), "ติดตามรวมทุกขนส่งได้ที่ www.baitoey.example/track โดยใส่หมายเลขคำสั่งซื้อและเบอร์โทรที่ใช้สั่ง"),
          ...notes.sources,
        ],
      };
    }
    case "delivered": {
      const delivered = field(o, "shipping", "ส่งถึงปลายทางเมื่อ")!;
      return {
        answer: `ขนส่งแจ้งว่าคำสั่งซื้อ ${o.id} ส่งถึงปลายทางแล้วเมื่อ ${delivered.value} ค่ะ${notes.text} ถ้ายังไม่ได้รับของ รบกวนตรวจกับคนในบ้าน เพื่อนบ้าน หรือป้อมยามก่อนนะคะ ถ้ายังไม่พบ แจ้งกลับมาภายใน 3 วันนับจากวันที่สถานะเป็น "จัดส่งสำเร็จ" ร้านจะเปิดเรื่องตรวจสอบกับขนส่งให้ค่ะ`,
        sources: [
          citeOrder(o, "shipping", delivered.line),
          cite(doc("manual:receiving#not-received"), 'แจ้งแอดมินภายใน 3 วันนับจากวันที่สถานะเป็น "จัดส่งสำเร็จ" พร้อมหมายเลขคำสั่งซื้อ'),
          ...notes.sources,
        ],
      };
    }
    case "delivery_failed": {
      const failures = o.timeline.filter((t) => t.event.startsWith("นำจ่ายไม่สำเร็จ"));
      const last = timelineLine(o, failures.at(-1)!.event);
      // The carrier tries once more after the first failure; later notes say what happens next.
      const retry = failures.length === 1;
      return {
        answer: `ขนส่งนำส่งคำสั่งซื้อ ${o.id} ไม่สำเร็จเมื่อ ${last.value} ค่ะ${notes.text}${
          retry ? " ขนส่งจะนำส่งซ้ำอีก 1 ครั้ง ถ้ายังไม่สำเร็จ พัสดุจะถูกเก็บไว้ที่สาขาของขนส่ง 3 วัน แล้วส่งกลับมาที่ร้านค่ะ" : ""
        }`,
        sources: [
          citeOrder(o, "timeline", last.line),
          ...notes.sources,
          ...(retry ? [cite(doc("manual:shipping#failed-delivery"), "ขนส่งจะนำส่งซ้ำอีก 1 ครั้ง รวมเป็น 2 ครั้ง")] : []),
        ],
      };
    }
    case "returned_to_sender": {
      const back = timelineLine(o, o.timeline.at(-1)!.event);
      return {
        answer: `พัสดุของคำสั่งซื้อ ${o.id} ตีกลับถึงร้านแล้วเมื่อ ${back.value} ค่ะ${notes.text} ถ้ายังต้องการสินค้า ร้านส่งใหม่ให้ได้ โดยชำระค่าส่งใหม่ตามขนส่งที่เลือก เช่น ส่งแบบธรรมดา 45 บาท แม้คำสั่งซื้อเดิมจะได้ส่งฟรีค่ะ`,
        sources: [
          citeOrder(o, "timeline", back.line),
          ...notes.sources,
          cite(doc("manual:shipping#failed-delivery"), "ชำระค่าส่งใหม่ตามขนส่งที่เลือก เช่น ส่งแบบธรรมดา 45 บาท แม้คำสั่งซื้อเดิมจะได้ส่งฟรี"),
        ],
      };
    }
    case "cancelled": {
      const event = [...o.timeline].reverse().find((t) => t.event.includes("ยกเลิก"))!;
      const cancelled = timelineLine(o, event.event);
      const refunded = refundSentence(o);
      const automatic = event.event.includes("อัตโนมัติ");
      // "ยกเลิกอัตโนมัติ: ไม่ได้ชำระเงินภายใน 24 ชั่วโมง" → the reason after the colon.
      const reason = event.event.includes(":") ? event.event.slice(event.event.indexOf(":") + 1).trim() : null;
      const why = reason ? ` ${automatic ? "ระบบยกเลิกอัตโนมัติ" : "ยกเลิก"}เพราะ${reason}ค่ะ` : "";
      return {
        answer: `คำสั่งซื้อ ${o.id} ถูกยกเลิกแล้วเมื่อ ${cancelled.value} ค่ะ${why}${refunded?.text ?? ""}${notes.text}${
          automatic ? " คำสั่งซื้อที่ถูกยกเลิกอัตโนมัติไม่มีผลเสียต่อบัญชีสมาชิก และคูปองที่ใช้จะได้คืนถ้ายังไม่หมดอายุค่ะ" : ""
        }`,
        sources: [
          citeOrder(o, "timeline", cancelled.line),
          ...(refunded ? [refunded.source] : []),
          ...notes.sources,
          ...(automatic ? [cite(doc("manual:payment#payment-deadline"), "ไม่มีผลเสียต่อบัญชีสมาชิก คูปองที่ใช้ในคำสั่งซื้อนั้นจะได้คืนถ้ายังไม่หมดอายุ")] : []),
        ],
      };
    }
    default:
      return refundReply(o, doc);
  }
}

/** "ร้านคืนเงิน 590 บาทแล้วเมื่อ …" from the order's payment section, when there is a refund. */
function refundSentence(o: MockOrder): { text: string; source: AnswerSource } | undefined {
  const amount = field(o, "payment", "ยอดคืนเงิน");
  if (!amount) return undefined;
  const at = field(o, "payment", "คืนเงินเมื่อ");
  return {
    text: at ? ` ร้านคืนเงิน ${amount.value}แล้วเมื่อ ${at.value} ค่ะ` : ` ร้านกำลังดำเนินการคืนเงิน ${amount.value}ค่ะ`,
    source: citeOrder(o, "payment", amount.line),
  };
}

function refundReply(o: MockOrder | undefined, doc: Doc): Draft {
  const timing = refundTiming(o, doc);
  const starts = "ร้านเริ่มคืนเงินเมื่ออนุมัติการยกเลิกคำสั่งซื้อ หรือเมื่อได้รับและตรวจสินค้าที่คืนแล้วค่ะ";
  if (!o) return { answer: `${starts} ${timing.text}`, sources: [timing.source] };
  const refunded = refundSentence(o);
  if (refunded) {
    const notes = notesOf(o);
    return {
      answer: `คำสั่งซื้อ ${o.id}${refunded.text}${notes.text} ${timing.text}`,
      sources: [refunded.source, ...notes.sources, timing.source],
    };
  }
  if (o.status === "return_requested") {
    const notes = notesOf(o);
    return {
      answer: `คำสั่งซื้อ ${o.id} อยู่ระหว่างขอคืนสินค้าค่ะ${notes.text} ${timing.text}`,
      sources: [citeOrder(o, "summary", statusQuote(o)), ...notes.sources, timing.source],
    };
  }
  // Nothing was paid, so there is nothing to refund: say where the order stands instead.
  if (o.payment.status === "unpaid") return orderStatusReply(o, doc);
  return {
    answer: `คำสั่งซื้อ ${o.id} ยังไม่มีการคืนเงิน สถานะตอนนี้คือ "${ORDER_STATUS_LABEL[o.status]}" ค่ะ ${starts} ${timing.text}`,
    sources: [citeOrder(o, "summary", statusQuote(o)), timing.source],
  };
}

/** Returns and exchanges: 7 days after delivery, counted from the order's own delivery date. */
function returnWindowReply(o: MockOrder | undefined, doc: Doc, what: "return" | "exchange"): Draft {
  const policy =
    what === "exchange"
      ? cite(doc("faq:faq-193"), 'เปลี่ยนไซซ์หรือสีของสินค้าเดียวกันได้ภายใน 7 วันนับจากวันที่สถานะเป็น "จัดส่งสำเร็จ"')
      : cite(doc("manual:returns#return-policy"), 'คืนสินค้าเพราะเปลี่ยนใจได้ภายใน 7 วันนับจากวันที่สถานะเป็น "จัดส่งสำเร็จ"');
  const action = what === "exchange" ? "ขอเปลี่ยนไซซ์หรือสี" : "ขอคืนสินค้าเพราะเปลี่ยนใจ";
  const conditions =
    what === "exchange"
      ? "สินค้าต้องยังไม่ผ่านการซักหรือใช้งานและป้ายอยู่ครบ เปลี่ยนได้ 1 ครั้งต่อสินค้า 1 ชิ้น และต้องมีไซซ์ที่ต้องการในสต็อกค่ะ"
      : "สินค้าต้องยังไม่ผ่านการใช้งาน อยู่ในบรรจุภัณฑ์เดิม พร้อมป้ายและอุปกรณ์ครบ ลูกค้าเป็นผู้ชำระค่าส่งคืน และร้านไม่คืนค่าส่งขาไปค่ะ";
  if (!o) {
    return { answer: `${action}ได้ภายใน 7 วันนับจากวันที่สถานะคำสั่งซื้อเป็น "จัดส่งสำเร็จ" ค่ะ ${conditions}`, sources: [policy] };
  }
  if (AFTER_SALE.has(o.status) || o.status === "returned_to_sender") return orderStatusReply(o, doc);
  if (o.channel === "marketplace") {
    return {
      answer: `คำสั่งซื้อ ${o.id} สั่งผ่านมะปรางมาร์เก็ตค่ะ การคืนสินค้าต้องกดผ่านปุ่มในแอปมะปรางมาร์เก็ต ซึ่งเปิดให้ขอคืนสินค้าได้ภายใน 7 วันหลังได้รับสินค้า และเงินคืนจะคืนผ่านมะปรางมาร์เก็ตค่ะ`,
      sources: [
        citeOrder(o, "summary", field(o, "summary", "สั่งซื้อผ่าน")!.line),
        cite(doc("faq:faq-310"), "ต้องกดผ่านปุ่มในแอปมะปรางมาร์เก็ต ซึ่งเปิดให้ขอคืนสินค้าได้ภายใน 7 วันหลังได้รับสินค้า"),
      ],
    };
  }
  const delivered = field(o, "shipping", "ส่งถึงปลายทางเมื่อ");
  if (o.status !== "delivered" || !delivered || !o.shipping.delivered_at) {
    return {
      answer: `คำสั่งซื้อ ${o.id} ยังไม่ได้ส่งถึงปลายทาง สถานะตอนนี้คือ "${ORDER_STATUS_LABEL[o.status]}" ค่ะ ${action}ได้ภายใน 7 วันนับจากวันที่สถานะเป็น "จัดส่งสำเร็จ" ค่ะ`,
      sources: [citeOrder(o, "summary", statusQuote(o)), policy],
    };
  }
  const deadline = formatDate(new Date(Date.parse(o.shipping.delivered_at) + 7 * DAY_MS));
  const notes = notesOf(o);
  return {
    answer: `คำสั่งซื้อ ${o.id} ส่งถึงปลายทางเมื่อ ${delivered.value} จึง${action}ได้ถึง ${deadline} ค่ะ ${conditions}${notes.text}`,
    sources: [citeOrder(o, "shipping", delivered.line), policy, ...notes.sources],
  };
}

/** Before packing: the shopper may still change or cancel the order. */
const CAN_CHANGE = new Set<MockOrder["status"]>(["awaiting_payment", "paid"]);
/** Cancelled or being returned: the status reply already says what happens to the money. */
const AFTER_SALE = new Set<MockOrder["status"]>(["cancelled", "return_requested", "refunded"]);
/** The parcel is with the carrier or back at the shop: the status reply says what the shopper can do. */
const PARCEL_STUCK = new Set<MockOrder["status"]>(["delivery_failed", "returned_to_sender"]);

const ENTRIES: Entry[] = [
  {
    keywords: ["บุบ", "แตก", "เสียหาย", "ชำรุด", "รั่ว", "ร้าว", "ฝาหัก"],
    build: (_o, doc) => ({
      answer:
        'ขออภัยในความไม่สะดวกค่ะ รบกวนถ่ายรูปกล่องด้านนอกให้เห็นรอยเสียหาย และถ่ายวิดีโอแกะกล่อง แล้วแจ้งภายใน 3 วันผ่าน "แจ้งปัญหาสินค้า" หรือเมนู "แจ้งปัญหา" ใน LINE OA นะคะ เลือกได้ระหว่างรับสินค้าชิ้นใหม่หรือรับเงินคืนเฉพาะสินค้าที่เสียหายค่ะ',
      sources: [cite(doc("manual:receiving#damaged"), 'แจ้งภายใน 3 วันผ่าน "แจ้งปัญหาสินค้า" หรือเมนู "แจ้งปัญหา" ใน LINE OA')],
    }),
  },
  {
    keywords: ["ได้สี", "แต่ได้", "ผิดสี", "ส่งผิด", "ผิดไซซ์", "ผิดรุ่น", "ได้ผิด"],
    build: (_o, doc) => ({
      answer:
        "ขออภัยในความผิดพลาดค่ะ รบกวนแจ้งภายใน 3 วันพร้อมวิดีโอแกะกล่อง และอย่าใช้งานหรือแกะซีลสินค้าที่ได้ผิดนะคะ เมื่ออนุมัติแล้ว ร้านจะส่งสินค้าที่ถูกต้องให้ฟรี และส่งรหัสส่งคืนแบบร้านชำระค่าส่งสำหรับสินค้าที่ได้ผิด รบกวนนำไปส่งที่จุดรับพัสดุของส่งไวเอ็กซ์เพรสภายใน 7 วันหลังได้รหัสส่งคืนค่ะ",
      sources: [
        cite(doc("faq:faq-167"), "แจ้งภายใน 3 วันพร้อมวิดีโอแกะกล่อง และอย่าใช้งานหรือแกะซีลสินค้าที่ได้ผิด"),
        cite(doc("manual:receiving#missing-wrong"), "ร้านส่งสินค้าที่ถูกต้องให้ฟรี และส่งรหัสส่งคืนแบบร้านชำระค่าส่งสำหรับสินค้าที่ได้ผิด"),
      ],
    }),
  },
  {
    keywords: ["ไม่ครบ", "ได้มาแค่", "ของขาด"],
    build: (_o, doc) => ({
      answer:
        'รบกวนตรวจก่อนว่าคำสั่งซื้อมีเลขพัสดุมากกว่า 1 เลขหรือไม่นะคะ สินค้าชิ้นใหญ่และสินค้าพรีออเดอร์ที่เลือกแยกส่งจะมาเป็นหลายกล่อง และสินค้าชิ้นเล็กอาจอยู่ใต้วัสดุกันกระแทกค่ะ ถ้ายังขาด แจ้งภายใน 3 วันหลังสถานะเป็น "จัดส่งสำเร็จ" พร้อมวิดีโอแกะกล่อง เมื่ออนุมัติแล้วร้านจะส่งสินค้าที่ขาดให้ใหม่ฟรีค่ะ',
      sources: [cite(doc("faq:faq-162"), "เมื่ออนุมัติแล้วร้านส่งสินค้าที่ขาดให้ใหม่ฟรีด้วยขนส่งแบบธรรมดา")],
    }),
  },
  {
    keywords: ["ผื่น", "แพ้", "เซรั่ม", "สกินแคร์", "เครื่องสำอาง", "ระคายเคือง"],
    build: (_o, doc) => ({
      answer:
        "ขออภัยที่ใช้แล้วไม่ถูกกับผิวนะคะ สกินแคร์และเครื่องสำอางที่เปิดซีลแล้วคืนไม่ได้ รวมถึงกรณีใช้แล้วแพ้หรือไม่ถูกกับผิวค่ะ ถ้ามีอาการระคายเคือง แนะนำให้หยุดใช้ทันทีและล้างออกด้วยน้ำสะอาดนะคะ ครั้งต่อไปทดสอบการแพ้ได้โดยทาเล็กน้อยที่ท้องแขนด้านในหรือหลังใบหู แล้วทิ้งไว้ 24 ชั่วโมงก่อนใช้ครั้งแรกค่ะ",
      sources: [
        cite(doc("faq:faq-187"), "สกินแคร์และเครื่องสำอางที่เปิดซีลแล้วคืนไม่ได้ รวมถึงกรณีใช้แล้วแพ้หรือไม่ถูกกับผิว"),
        cite(doc("manual:product-info#skincare-allergy"), "ถ้ามีอาการระคายเคือง ให้หยุดใช้ทันทีและล้างออกด้วยน้ำสะอาด"),
      ],
    }),
  },
  {
    keywords: ["หัวชาร์จ", "65w", "โน้ตบุ๊ก"],
    build: (_o, doc) => ({
      answer:
        "หัวชาร์จ GaN 65W ชาร์จโน้ตบุ๊กได้ ถ้าโน้ตบุ๊กชาร์จผ่านช่อง USB-C ค่ะ ต้องใช้คู่กับสาย USB-C ที่รองรับ 60 วัตต์ขึ้นไป เช่น สายชาร์จ USB-C to USB-C 60W ของร้านค่ะ ถ้าโน้ตบุ๊กต้องการไฟมากกว่า 65 วัตต์ อาจชาร์จช้าลงหรือชาร์จได้เฉพาะตอนปิดเครื่องค่ะ",
      sources: [
        cite(doc("faq:faq-055"), "โน้ตบุ๊กที่ต้องการไฟมากกว่า 65 วัตต์อาจชาร์จช้าลงหรือชาร์จได้เฉพาะตอนปิดเครื่อง"),
        cite(doc("product:p-071"), "ชาร์จโน้ตบุ๊กที่ชาร์จผ่าน USB-C PD ได้สูงสุด 65 วัตต์"),
      ],
    }),
  },
  {
    keywords: ["เพจ", "ปลอม", "ร้านจริง", "ถูกกว่า", "มิจฉาชีพ"],
    build: (_o, doc) => ({
      answer:
        'ช่องทางทางการของใบเตยช็อปมีเพียงเว็บไซต์ www.baitoey.example, LINE OA "ใบเตยช็อป" ที่มีเครื่องหมายบัญชีทางการ, ร้าน "ใบเตยช็อป Official" บนมะปรางมาร์เก็ต, โทรศัพท์ 02-000-4455 และอีเมลที่ลงท้ายด้วย @baitoey.example ค่ะ เพจที่ขายถูกกว่าปกติมาก ให้โอนเข้าบัญชีชื่อบุคคล หรือเร่งให้รีบโอน เป็นสัญญาณของเพจปลอมค่ะ ส่งลิงก์มาให้แอดมินตรวจสอบก่อนชำระเงินได้เลยนะคะ',
      sources: [
        cite(doc("faq:faq-281"), "สัญญาณของเพจปลอม เช่น ขายราคาถูกกว่าปกติมาก ให้โอนเข้าบัญชีชื่อบุคคล หรือเร่งให้รีบโอน"),
        cite(doc("manual:contact#scams"), "โทรศัพท์ 02-000-4455 และอีเมลที่ลงท้ายด้วย @baitoey.example"),
      ],
    }),
  },
  {
    keywords: ["เกาะ", "สมุย", "ห่างไกล"],
    build: (_o, doc) => ({
      answer:
        "ส่งได้ค่ะ ที่อยู่บนเกาะ เช่น เกาะสมุย เป็นพื้นที่ห่างไกล มีค่าส่งเพิ่ม 50 บาทต่อคำสั่งซื้อ ซึ่งส่งฟรีและคูปองส่งฟรีไม่ครอบคลุมค่านี้ค่ะ ใช้เวลาเพิ่มจากปกติอีก 1–3 วัน ส่งได้เฉพาะแบบธรรมดาด้วยส่งไวเอ็กซ์เพรส และใช้เก็บเงินปลายทางได้ค่ะ",
      sources: [
        cite(doc("faq:faq-130"), "เกาะสมุยเป็นพื้นที่ห่างไกล คิดค่าส่งเพิ่ม 50 บาทต่อคำสั่งซื้อ ซึ่งส่งฟรีและคูปองส่งฟรีไม่ครอบคลุม"),
        cite(doc("manual:shipping#remote-bulky"), "ส่งได้เฉพาะแบบธรรมดาด้วยส่งไวเอ็กซ์เพรส ด่วนจี๋และม้าเร็วเดลิเวอรี่ไม่ให้บริการ"),
      ],
    }),
  },
  {
    keywords: ["599", "เมื่อก่อน", "ไม่ส่งฟรี", "ยอดขั้นต่ำ"],
    build: (_o, doc) => ({
      answer:
        "ยอดขั้นต่ำส่งฟรีเปลี่ยนจาก 599 บาทเป็น 699 บาท สำหรับคำสั่งซื้อที่ยืนยันตั้งแต่วันที่ 1 มี.ค. 2026 ค่ะ ยอดคิดจากสินค้าหลังราคาลดและคูปอง ไม่รวมค่าส่งและค่าห่อของขวัญ คำสั่งซื้อที่ยอดยังไม่ถึง 699 บาทจึงต้องชำระค่าส่งแบบธรรมดา 45 บาท หรือใช้คูปองส่งฟรีถ้ามีค่ะ",
      sources: [
        cite(doc("faq:faq-123"), "ยอดขั้นต่ำส่งฟรีเปลี่ยนจาก 599 บาทเป็น 699 บาท สำหรับคำสั่งซื้อที่ยืนยันตั้งแต่วันที่ 1 มี.ค. 2026"),
        cite(doc("manual:policy-changes#free-shipping-2026"), "ส่งแบบธรรมดาฟรีเมื่อยอดสินค้าหลังหักส่วนลดตั้งแต่ 699 บาท"),
      ],
    }),
  },
  {
    keywords: ["จ่ายเงินไปแล้ว", "จ่ายแล้ว", "โอนไปแล้ว", "โอนเงินไปแล้ว", "โอนแล้ว", "ยังขึ้นรอชำระ", "รอชำระเงิน", "สลิป"],
    build(o, doc, optional) {
      if (o) return orderStatusReply(o, doc);
      const chat = optional("chat:chat-0004");
      return {
        answer:
          'ชำระด้วยพร้อมเพย์ QR ระบบยืนยันอัตโนมัติภายในประมาณ 5 นาทีค่ะ ถ้าโอนเงินเข้าบัญชี รบกวนแจ้งชำระเงินพร้อมสลิปที่ www.baitoey.example/payment-notice หรือส่งรูปสลิปพร้อมหมายเลขคำสั่งซื้อในแชตนี้นะคะ ร้านตรวจภายใน 1 ชั่วโมงในช่วง 09:00–21:00 น. สลิปที่ส่งหลัง 21:00 น. จะตรวจในเช้าวันถัดไป เมื่อยืนยันแล้วสถานะจะเปลี่ยนเป็น "ชำระเงินแล้ว" ค่ะ',
        sources: [
          cite(doc("faq:faq-142"), "การโอนเงินเข้าบัญชีต้องแจ้งชำระเงินพร้อมสลิปก่อน แล้วร้านตรวจภายใน 1 ชั่วโมงในช่วง 09:00–21:00 น."),
          cite(doc("manual:payment#payment-proof"), "หน้า www.baitoey.example/payment-notice ใส่หมายเลขคำสั่งซื้อ ยอดโอน เวลาโอน และแนบรูปสลิป"),
          ...(chat ? [cite(chat, "ร้านตรวจสลิปภายใน 1 ชั่วโมงในช่วง 09:00–21:00 น.")] : []),
        ],
      };
    },
  },
  {
    keywords: ["ชำระภายใน", "ต้องชำระ", "หมดเวลาชำระ", "จ่ายภายใน"],
    build: (o, doc) =>
      o
        ? orderStatusReply(o, doc)
        : {
            answer:
              "คำสั่งซื้อบนเว็บไซต์ต้องชำระภายใน 24 ชั่วโมงหลังยืนยันคำสั่งซื้อ คำสั่งซื้อจาก LINE OA ต้องชำระภายใน 24 ชั่วโมงหลังแอดมินส่งใบสรุปคำสั่งซื้อ ส่วนคำสั่งซื้อที่มีสินค้าแฟลชเซลต้องชำระภายใน 30 นาทีค่ะ ถ้าไม่ชำระภายในเวลา ระบบจะยกเลิกอัตโนมัติและปล่อยสินค้าคืนสต็อกค่ะ",
            sources: [cite(doc("manual:payment#payment-deadline"), "ไม่เช่นนั้นระบบจะยกเลิกอัตโนมัติและปล่อยสินค้าคืนสต็อก")],
          },
  },
  {
    keywords: ["เปลี่ยนไซซ์", "เปลี่ยนสี", "เปลี่ยนเป็นไซซ์"],
    build: (o, doc) => returnWindowReply(o, doc, "exchange"),
  },
  {
    keywords: ["คืนสินค้า", "คืนของ", "ส่งของคืน", "ขอคืน", "เปลี่ยนใจ", "ไม่ชอบ"],
    build: (o, doc) => returnWindowReply(o, doc, "return"),
  },
  {
    keywords: ["คืนเงิน", "เงินคืน", "ยอดในบัตร", "ได้เงิน"],
    build: (o, doc) => refundReply(o, doc),
  },
  {
    keywords: ["ยกเลิก"],
    build(o, doc) {
      const policy = doc("manual:ordering#cancel-order");
      if (!o) {
        return {
          answer:
            'ยกเลิกคำสั่งซื้อได้เมื่อสถานะยังเป็น "รอชำระเงิน" หรือ "ชำระเงินแล้ว" ค่ะ หลังเข้าสถานะ "กำลังแพ็ก" แล้วยกเลิกไม่ได้ ถ้าไม่ต้องการสินค้า รอรับแล้วยื่นคืนสินค้าตามเงื่อนไขการคืนได้ ซึ่งลูกค้าเป็นผู้ชำระค่าส่งคืนค่ะ คำสั่งซื้อที่ชำระแล้วจะได้เงินคืนเต็มจำนวนรวมค่าส่งค่ะ',
          sources: [cite(policy, 'เมื่อคำสั่งซื้ออยู่ในสถานะ "รอชำระเงิน" หรือ "ชำระเงินแล้ว"')],
        };
      }
      if (AFTER_SALE.has(o.status) || PARCEL_STUCK.has(o.status)) return orderStatusReply(o, doc);
      // Already delivered: what is left is a return, within its own window.
      if (o.status === "delivered") return returnWindowReply(o, doc, "return");
      if (o.channel === "marketplace") {
        return {
          answer: `คำสั่งซื้อ ${o.id} สั่งผ่านมะปรางมาร์เก็ตค่ะ การยกเลิกต้องกดผ่านปุ่มในแอปมะปรางมาร์เก็ต และเงินคืนจะคืนผ่านมะปรางมาร์เก็ตค่ะ`,
          sources: [
            citeOrder(o, "summary", field(o, "summary", "สั่งซื้อผ่าน")!.line),
            cite(doc("faq:faq-310"), "การยกเลิก คืนสินค้า และคืนเงินของคำสั่งซื้อบนมะปรางมาร์เก็ต ต้องกดผ่านปุ่มในแอปมะปรางมาร์เก็ต"),
          ],
        };
      }
      const label = ORDER_STATUS_LABEL[o.status];
      if (CAN_CHANGE.has(o.status)) {
        return {
          answer: `คำสั่งซื้อ ${o.id} ยังยกเลิกได้ค่ะ เพราะสถานะยังเป็น "${label}" ยืนยันการยกเลิกในแชตนี้ได้เลยนะคะ${
            o.status === "paid" ? " คำสั่งซื้อที่ชำระแล้วจะได้เงินคืนเต็มจำนวนรวมค่าส่งค่ะ" : ""
          }`,
          sources: [
            citeOrder(o, "summary", statusQuote(o)),
            cite(policy, o.status === "paid" ? "คำสั่งซื้อที่ชำระแล้วจะได้เงินคืนเต็มจำนวนรวมค่าส่ง" : 'เมื่อคำสั่งซื้ออยู่ในสถานะ "รอชำระเงิน" หรือ "ชำระเงินแล้ว"'),
          ],
        };
      }
      return {
        answer: `คำสั่งซื้อ ${o.id} ยกเลิกไม่ได้แล้วค่ะ เพราะสถานะตอนนี้คือ "${label}" ถ้าไม่ต้องการสินค้า รบกวนรอรับแล้วยื่นคืนสินค้าตามเงื่อนไขการคืนได้ ซึ่งลูกค้าเป็นผู้ชำระค่าส่งคืนค่ะ`,
        sources: [
          citeOrder(o, "summary", statusQuote(o)),
          cite(policy, "ถ้าไม่ต้องการสินค้า ให้รอรับแล้วยื่นคืนสินค้าตามเงื่อนไขการคืน ซึ่งลูกค้าเป็นผู้ชำระค่าส่งคืน"),
        ],
      };
    },
  },
  {
    keywords: ["เปลี่ยนที่อยู่", "แก้ที่อยู่", "ที่อยู่ผิด", "แก้ไขที่อยู่"],
    build(o, doc) {
      const policy = cite(doc("manual:ordering#change-order"), 'แก้ไขได้เฉพาะคำสั่งซื้อที่อยู่ในสถานะ "รอชำระเงิน" หรือ "ชำระเงินแล้ว"');
      if (!o) {
        return {
          answer:
            'แก้ที่อยู่จัดส่งได้เมื่อคำสั่งซื้อยังอยู่ในสถานะ "รอชำระเงิน" หรือ "ชำระเงินแล้ว" ค่ะ รบกวนแจ้งหมายเลขคำสั่งซื้อและที่อยู่ใหม่ในแชตนี้นะคะ เมื่อเข้าสถานะ "กำลังแพ็ก" แล้วจะแก้ไขไม่ได้ค่ะ',
          sources: [policy],
        };
      }
      if (AFTER_SALE.has(o.status) || PARCEL_STUCK.has(o.status) || o.status === "delivered") return orderStatusReply(o, doc);
      const label = ORDER_STATUS_LABEL[o.status];
      if (o.status === "packing") {
        return {
          answer: `คำสั่งซื้อ ${o.id} แก้ที่อยู่ไม่ได้แล้วค่ะ เพราะคลังสินค้ากำลังแพ็กของ เมื่อเข้าสถานะ "กำลังแพ็ก" แล้วจะแก้ไขใด ๆ ไม่ได้ค่ะ`,
          sources: [
            citeOrder(o, "summary", statusQuote(o)),
            cite(doc("manual:ordering#change-order"), 'เมื่อเข้าสถานะ "กำลังแพ็ก" แล้วจะแก้ไขใด ๆ ไม่ได้'),
          ],
        };
      }
      if (CAN_CHANGE.has(o.status)) {
        return {
          answer: `คำสั่งซื้อ ${o.id} ยังแก้ที่อยู่ได้ค่ะ เพราะสถานะยังเป็น "${label}" รบกวนแจ้งที่อยู่ใหม่ในแชตนี้นะคะ ถ้าที่อยู่ใหม่ทำให้ค่าส่งเปลี่ยน ต้องชำระส่วนต่างก่อนร้านแพ็กของค่ะ`,
          sources: [citeOrder(o, "summary", statusQuote(o)), policy],
        };
      }
      return {
        answer: `คำสั่งซื้อ ${o.id} แก้ที่อยู่ไม่ได้แล้วค่ะ เพราะสถานะตอนนี้คือ "${label}" ถ้าขนส่งแจ้งว่าที่อยู่ผิด ร้านจะติดต่อขอที่อยู่ที่ถูกต้อง และถ้าแก้ได้ก่อนพัสดุตีกลับ ขนส่งจะนำส่งต่อโดยไม่มีค่าใช้จ่ายค่ะ`,
        sources: [
          citeOrder(o, "summary", statusQuote(o)),
          cite(doc("faq:faq-160"), "ถ้าขนส่งแจ้งว่าที่อยู่ผิด ร้านจะติดต่อขอที่อยู่ที่ถูกต้อง ถ้าแก้ได้ก่อนพัสดุตีกลับ ขนส่งจะนำส่งต่อโดยไม่มีค่าใช้จ่าย"),
        ],
      };
    },
  },
  {
    keywords: ["ปลายทาง", "cod"],
    build: (_o, doc) => ({
      answer:
        "เก็บเงินปลายทางใช้ได้กับคำสั่งซื้อบนเว็บไซต์และ LINE OA ที่ยอดรวมหลังหักส่วนลดไม่เกิน 5,000 บาทค่ะ มีค่าธรรมเนียม 30 บาทต่อคำสั่งซื้อ ซึ่งเก็บเพิ่มแม้คำสั่งซื้อนั้นได้ส่งฟรี ชำระเป็นเงินสดกับพนักงานขนส่งเท่านั้น และใช้ไม่ได้กับสินค้าพรีออเดอร์ค่ะ",
      sources: [
        cite(doc("manual:payment#cod"), "ใช้ได้กับคำสั่งซื้อบนเว็บไซต์และ LINE OA ที่ยอดรวมหลังหักส่วนลดไม่เกิน 5,000 บาท"),
      ],
    }),
  },
  {
    keywords: ["ช่องทางชำระ", "จ่ายเงิน", "พร้อมเพย์", "บัตรเครดิต", "จ่ายยังไง", "ชำระยังไง"],
    build: (_o, doc) => ({
      answer:
        "คำสั่งซื้อบนเว็บไซต์และ LINE OA ชำระได้ 4 ช่องทางค่ะ คือ พร้อมเพย์ QR โอนเงินเข้าบัญชี (แจ้งชำระเงินพร้อมสลิป) บัตรเครดิต/เดบิต และเก็บเงินปลายทาง ซึ่งมีค่าธรรมเนียม 30 บาทค่ะ บัญชีรับโอนของร้านมีบัญชีเดียว คือ ธนาคารรวมใจ ชื่อบัญชี บจก. ใบเตย ไลฟ์สไตล์ ค่ะ",
      sources: [
        cite(doc("manual:payment#payment-methods"), "คำสั่งซื้อบนเว็บไซต์และ LINE OA ชำระได้ 4 ช่องทาง"),
      ],
    }),
  },
  {
    keywords: ["เลขพัสดุ", "ติดตามพัสดุ", "แทร็ก", "tracking", "เช็กพัสดุ"],
    build(o, doc) {
      const tracking = doc("manual:shipping#tracking");
      if (!o) {
        return {
          answer:
            "ร้านส่งเลขพัสดุทาง SMS อีเมล และ LINE ภายใน 21:00 น. ของวันที่ส่งของค่ะ ติดตามรวมทุกขนส่งได้ที่ www.baitoey.example/track โดยใส่หมายเลขคำสั่งซื้อและเบอร์โทรที่ใช้สั่งค่ะ",
          sources: [cite(tracking, "ร้านส่งเลขพัสดุทาง SMS อีเมล และ LINE (ถ้าเชื่อมบัญชีไว้) ภายใน 21:00 น. ของวันที่ส่งของ")],
        };
      }
      const number = field(o, "shipping", "เลขพัสดุ")!;
      if (o.shipping.tracking_no !== null && (o.status === "delivered" || AFTER_SALE.has(o.status))) {
        const delivered = field(o, "shipping", "ส่งถึงปลายทางเมื่อ");
        return {
          answer: `คำสั่งซื้อ ${o.id} ส่งผ่าน${o.shipping.carrier} เลขพัสดุ ${number.value} ค่ะ${
            delivered ? ` ส่งถึงปลายทางเมื่อ ${delivered.value} ค่ะ` : ""
          } สถานะคำสั่งซื้อตอนนี้คือ "${ORDER_STATUS_LABEL[o.status]}" ค่ะ`,
          sources: [citeOrder(o, "shipping", number.line), citeOrder(o, "summary", statusQuote(o))],
        };
      }
      const notSentYet = o.shipping.tracking_no === null && (CAN_CHANGE.has(o.status) || o.status === "packing");
      if (!notSentYet) return orderStatusReply(o, doc);
      return {
        answer: `คำสั่งซื้อ ${o.id} ยังไม่มีเลขพัสดุค่ะ เพราะยังไม่ได้ส่งพัสดุ สถานะตอนนี้คือ "${ORDER_STATUS_LABEL[o.status]}" เลขพัสดุจะแจ้งให้หลังสถานะเปลี่ยนเป็น "จัดส่งแล้ว" ค่ะ`,
        sources: [
          citeOrder(o, "shipping", number.line),
          cite(tracking, 'เลขพัสดุจะมาหลังสถานะเปลี่ยนเป็น "จัดส่งแล้ว"'),
        ],
      };
    },
  },
  {
    keywords: ["พรีออเดอร์", "ส่งแยก", "ยังไม่ส่งทั้งหมด"],
    build: (o, doc) =>
      o
        ? orderStatusReply(o, doc)
        : {
            answer:
              'สินค้าพรีออเดอร์คือสินค้าที่เปิดให้สั่งก่อนเข้าคลังค่ะ หน้าสินค้ามีป้าย "พรีออเดอร์" และวันที่คาดว่าจะส่งได้ คำสั่งซื้อจะอยู่ในสถานะ "ชำระเงินแล้ว" จนกว่าสินค้าเข้าคลัง แล้วจะส่งตามรอบปกติ และยกเลิกได้ทุกเมื่อก่อนจัดส่งโดยได้เงินคืนเต็มจำนวนค่ะ',
            sources: [cite(doc("manual:services#preorder"), "ยกเลิกได้ทุกเมื่อก่อนจัดส่ง และได้เงินคืนเต็มจำนวน")],
          },
  },
  {
    keywords: ["ยังไม่ได้เลย", "ของยังไม่ได้", "ยังไม่ได้ของ", "ยังไม่ได้รับ", "สั่งไป", "ยังไม่มา"],
    build: (o, doc) =>
      o
        ? orderStatusReply(o, doc)
        : {
            answer:
              'ตรวจสถานะได้ที่หน้าคำสั่งซื้อหรือ www.baitoey.example/track ค่ะ ถ้าสถานะยังเป็น "ชำระเงินแล้ว" หรือ "กำลังแพ็ก" แปลว่ายังไม่ได้ส่ง ถ้าเป็น "จัดส่งแล้ว" ระยะเวลาส่งนับจากวันที่ส่งให้ขนส่งค่ะ ถ้าสถานะไม่เปลี่ยนเกิน 3 วันทำการ รบกวนแจ้งหมายเลขคำสั่งซื้อในแชตนี้ ร้านจะสอบถามขนส่งและแจ้งผลภายใน 2 วันทำการค่ะ',
            sources: [
              cite(doc("faq:faq-141"), "ถ้าสถานะไม่เปลี่ยนเกิน 3 วันทำการ แจ้งแอดมินพร้อมหมายเลขคำสั่งซื้อได้ ร้านจะสอบถามขนส่งและแจ้งผลภายใน 2 วันทำการ"),
              cite(doc("manual:shipping#tracking"), 'ถ้าสถานะยังเป็น "ชำระเงินแล้ว" หรือ "กำลังแพ็ก" แปลว่ายังไม่ได้ส่ง'),
            ],
          },
  },
  {
    keywords: ["กี่วัน", "ได้ของ", "ของถึง", "ถึงเมื่อไหร่", "จะถึง", "จะส่ง", "ส่งเมื่อไหร่", "ส่งของเมื่อไหร่"],
    build: (o, doc) =>
      o
        ? orderStatusReply(o, doc)
        : {
            answer:
              "คลังสินค้าทำงานวันจันทร์–เสาร์ คำสั่งซื้อที่ชำระเงินก่อน 13:00 น. จะส่งให้ขนส่งภายในวันเดียวกัน ที่ชำระหลัง 13:00 น. จะส่งในวันทำการถัดไปค่ะ ส่งแบบธรรมดานับจากวันที่ส่งให้ขนส่ง กรุงเทพฯ และปริมณฑลใช้เวลา 1–2 วันทำการ ภาคกลาง ภาคตะวันออก และภาคตะวันตก 2–3 วันทำการ ภาคเหนือ ภาคตะวันออกเฉียงเหนือ และภาคใต้ 2–4 วันทำการ พื้นที่ห่างไกลเพิ่มอีก 1–3 วันค่ะ",
            sources: [cite(doc("manual:shipping#delivery-time"), "คลังทำงานวันจันทร์–เสาร์ คำสั่งซื้อที่ชำระเงินก่อน 13:00 น. ส่งให้ขนส่งภายในวันเดียวกัน")],
          },
  },
  {
    keywords: ["ค่าส่ง", "ส่งฟรี", "ครบเท่าไหร่"],
    build: (_o, doc) => ({
      answer:
        "ส่งแบบธรรมดาด้วยส่งไวเอ็กซ์เพรส 45 บาทต่อคำสั่งซื้อค่ะ คำสั่งซื้อบนเว็บไซต์และ LINE OA ที่ยอดสินค้าหลังหักส่วนลดตั้งแต่ 699 บาทส่งแบบธรรมดาฟรี และสมาชิกระดับ Silver และ Gold ส่งแบบธรรมดาฟรีทุกคำสั่งซื้อค่ะ ส่วนพื้นที่ห่างไกลมีค่าส่งเพิ่ม 50 บาทค่ะ",
      sources: [
        cite(doc("faq:faq-122"), "ส่งแบบธรรมดาด้วยส่งไวเอ็กซ์เพรส 45 บาทต่อคำสั่งซื้อ"),
        cite(doc("manual:shipping#carriers-fees"), "คำสั่งซื้อบนเว็บไซต์และ LINE OA ที่ยอดสินค้าหลังหักส่วนลดตั้งแต่ 699 บาทขึ้นไป ส่งแบบธรรมดาฟรี"),
      ],
    }),
  },
  {
    keywords: ["รับประกัน", "เคลม", "ประกันกี่"],
    build: (_o, doc) => ({
      answer:
        'แจ้งเคลมได้ที่หน้าคำสั่งซื้อ ปุ่ม "แจ้งเคลมสินค้า" หรือเมนู "แจ้งปัญหา" ใน LINE OA ค่ะ รบกวนส่งหมายเลขคำสั่งซื้อ หมายเลขเครื่อง อาการที่พบ และวิดีโอที่เห็นอาการเสียชัดเจน ร้านจะแจ้งผลพิจารณาภายใน 2 วันทำการค่ะ',
      sources: [
        cite(doc("manual:warranty#warranty-claim"), "อาการที่พบ และวิดีโอที่เห็นอาการเสียชัดเจน"),
      ],
    }),
  },
  {
    keywords: ["ไซซ์", "รอบอก", "ตารางไซซ์"],
    build: (_o, doc) => ({
      answer:
        "เสื้อยืดคอกลมคอตตอน 100% วัดรอบอก/ความยาวเป็นนิ้วค่ะ S 36/27, M 38/28, L 40/29, XL 42/30 และ 2XL 44/31 ตารางไซซ์เป็นขนาดของตัวเสื้อ ไม่ใช่ขนาดตัวคน แนะนำให้เผื่ออย่างน้อย 2 นิ้วจากรอบอกจริงค่ะ ถ้าอยู่ระหว่าง 2 ไซซ์ แนะนำไซซ์ใหญ่ เพราะผ้าคอตตอน 100% อาจหดได้ไม่เกิน 3% หลังซักครั้งแรกค่ะ",
      sources: [
        cite(doc("product:p-081"), "ไซซ์ (รอบอก/ความยาว นิ้ว): S 36/27, M 38/28, L 40/29, XL 42/30, 2XL 44/31"),
        // Paraphrased on purpose: shows how an unverified citation looks.
        cite(doc("manual:product-info#size-guide"), "เสื้อคอตตอนอาจหดเล็กน้อยหลังซัก"),
      ],
    }),
  },
];

export interface MockAnswer {
  status: AnswerStatus;
  answer: string;
  cs_note: string | null;
  sources: AnswerSource[];
}

const NOT_FOUND: MockAnswer = { status: "not_found", answer: NOT_FOUND_REPLY, cs_note: NOT_FOUND_CS_NOTE, sources: [] };

export function answerQuestion(orderId: string | null, question: string, approvedChats: KnowledgeDoc[]): MockAnswer {
  const order = findOrder(orderId);
  const q = question.toLowerCase();
  const docs = [...POLICIES, ...PRODUCT_DOCS, ...FAQ, ...approvedChats];
  const optional = (ref: string) => docs.find((d) => d.source_ref === ref);
  const byRef = (ref: string) => {
    const found = optional(ref);
    if (!found) throw new Error(`unknown source ${ref}`);
    return found;
  };

  let best: Entry | undefined;
  let bestScore = 0;
  for (const entry of ENTRIES) {
    const hits = entry.keywords.filter((k) => q.includes(k)).length;
    if (hits > bestScore) {
      best = entry;
      bestScore = hits;
    }
  }
  if (!best) return NOT_FOUND;
  const draft = best.build(order, byRef, optional);
  // Order scoping: a source from another order must never appear.
  const sources = draft.sources.filter((s) => s.order_id === null || s.order_id === orderId);
  // Like the server: an answer with nothing to cite is not an answer.
  if (sources.length === 0) return NOT_FOUND;
  return { status: "answered", answer: draft.answer, cs_note: null, sources };
}
