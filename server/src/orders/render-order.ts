import type { OrderSection, OrderStatus, OrderSummary, SalesChannel } from "@cs/shared";
import type { SourceDocument } from "../ingest/source-document.js";
import { orderTotals, type Order, type PaymentMethod, type PaymentStatus } from "./order.types.js";
import { baht, thaiDate, thaiDateTime } from "./thai-format.js";

export const ORDER_SECTION_IDS = ["summary", "items", "payment", "shipping", "timeline", "notes"] as const;
export type OrderSectionId = (typeof ORDER_SECTION_IDS)[number];

const SECTION_TITLES: Record<OrderSectionId, string> = {
  summary: "สรุปคำสั่งซื้อ",
  items: "รายการสินค้าและยอดเงิน",
  payment: "การชำระเงิน",
  shipping: "การจัดส่ง",
  timeline: "ความเคลื่อนไหว",
  notes: "หมายเหตุ",
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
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

const CHANNEL_LABELS: Record<SalesChannel, string> = {
  website: "เว็บไซต์ของร้าน",
  line: "LINE ของร้าน",
  marketplace: "ร้านบนมาร์เก็ตเพลส",
};

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  promptpay: "พร้อมเพย์ QR",
  bank_transfer: "โอนเงินเข้าบัญชีร้าน",
  card: "บัตรเครดิต/เดบิต",
  cod: "เก็บเงินปลายทาง",
};

const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: "ยังไม่ได้ชำระ",
  paid: "ชำระแล้ว",
  refunded: "คืนเงินแล้ว",
  partially_refunded: "คืนเงินบางส่วนแล้ว",
};

/**
 * The label of each "label: value" line an order renders. The extractive answer model maps a
 * shopper's question to these fields (llm/order-intents.ts), so they are shared, not retyped.
 */
export const ORDER_FIELD_LABELS = {
  orderNumber: "เลขคำสั่งซื้อ",
  channel: "สั่งซื้อผ่าน",
  orderedAt: "วันที่สั่งซื้อ",
  status: "สถานะคำสั่งซื้อ",
  itemCount: "จำนวนสินค้า",
  total: "ยอดรวมทั้งสิ้น",
  subtotal: "ราคาสินค้ารวม",
  /** Followed by the discount's own label: "ส่วนลด คูปอง NEWBIE100: ลด 100 บาท". */
  discount: "ส่วนลด",
  shippingFee: "ค่าจัดส่ง",
  surcharge: "ค่าส่งพื้นที่ห่างไกล",
  /** Followed by the payment method: "ค่าธรรมเนียมเก็บเงินปลายทาง: 30 บาท". */
  paymentFee: "ค่าธรรมเนียม",
  paymentMethod: "วิธีชำระเงิน",
  paymentStatus: "สถานะการชำระเงิน",
  paidAt: "ชำระเงินเมื่อ",
  payBy: "ต้องชำระภายใน",
  refundAmount: "ยอดคืนเงิน",
  refundedAt: "คืนเงินเมื่อ",
  refundPending: "สถานะการคืนเงิน",
  refundReason: "เหตุผลการคืนเงิน",
  carrier: "ขนส่ง",
  province: "จังหวัดปลายทาง",
  trackingNumber: "เลขพัสดุ",
  shippedAt: "ส่งพัสดุเมื่อ",
  estimatedDelivery: "กำหนดถึงโดยประมาณ",
  deliveredAt: "ส่งถึงปลายทางเมื่อ",
} as const;
const L = ORDER_FIELD_LABELS;

export function orderSourceRef(orderId: string, sectionId: OrderSectionId): string {
  return `order:${orderId}#${sectionId}`;
}

export function toOrderSummary(order: Order): OrderSummary {
  const totals = orderTotals(order);
  return {
    id: order.id,
    channel: order.channel,
    status: order.status,
    status_label: ORDER_STATUS_LABELS[order.status],
    ordered_at: new Date(order.orderedAt).toISOString(),
    item_count: totals.itemCount,
    total_thb: totals.total,
  };
}

/**
 * Renders an order as Thai text sections: the same text the CS agent sees and the answer model
 * reads. Totals are computed here, never taken from the data.
 */
export function renderOrderSections(order: Order): OrderSection[] {
  const contents: Record<OrderSectionId, string> = {
    summary: renderSummary(order),
    items: renderItems(order),
    payment: renderPayment(order),
    shipping: renderShipping(order),
    timeline: renderTimeline(order),
    notes: renderNotes(order),
  };
  return ORDER_SECTION_IDS.map((sectionId) => ({
    source_ref: orderSourceRef(order.id, sectionId),
    section_id: sectionId,
    title: `คำสั่งซื้อ ${order.id} › ${SECTION_TITLES[sectionId]}`,
    content: contents[sectionId],
  }));
}

function renderSummary(order: Order): string {
  const totals = orderTotals(order);
  return lines(
    `${L.orderNumber}: ${order.id}`,
    `${L.channel}: ${CHANNEL_LABELS[order.channel]}`,
    `${L.orderedAt}: ${thaiDateTime(order.orderedAt)}`,
    `${L.status}: ${ORDER_STATUS_LABELS[order.status]}`,
    `${L.itemCount}: ${totals.itemCount} ชิ้น`,
    `${L.total}: ${baht(totals.total)}`,
  );
}

function renderItems(order: Order): string {
  const totals = orderTotals(order);
  return lines(
    ...order.items.map((item) => {
      const variant = item.variant === null ? "" : ` (${item.variant})`;
      return `- ${item.productName}${variant} จำนวน ${item.qty} ชิ้น ราคาชิ้นละ ${baht(item.unitPrice)} รวม ${baht(item.qty * item.unitPrice)}`;
    }),
    `${L.subtotal}: ${baht(totals.subtotal)}`,
    ...order.discounts.map((discount) => `${L.discount} ${discount.label}: ลด ${baht(discount.amount)}`),
    `${L.shippingFee}: ${shippingFeeText(order.shipping.fee)}`,
    ...(totals.surcharge === 0 ? [] : [`${L.surcharge}: ${baht(totals.surcharge)}`]),
    ...(totals.paymentFee === 0 ? [] : [`${L.paymentFee}${PAYMENT_METHOD_LABELS[order.payment.method]}: ${baht(totals.paymentFee)}`]),
    `${L.total}: ${baht(totals.total)}`,
  );
}

function renderPayment(order: Order): string {
  const { payment } = order;
  return lines(
    `${L.paymentMethod}: ${PAYMENT_METHOD_LABELS[payment.method]}`,
    `${L.paymentStatus}: ${PAYMENT_STATUS_LABELS[payment.status]}`,
    ...(payment.paid_at === null ? [] : [`${L.paidAt}: ${thaiDateTime(payment.paid_at)}`]),
    ...(payment.pay_by === null ? [] : [`${L.payBy}: ${thaiDateTime(payment.pay_by)}`]),
    ...(payment.refund === null ? [] : renderRefund(payment.refund)),
  );
}

function renderRefund(refund: NonNullable<Order["payment"]["refund"]>): string[] {
  return [
    `${L.refundAmount}: ${baht(refund.amount)}`,
    refund.at === null ? `${L.refundPending}: กำลังดำเนินการคืนเงิน` : `${L.refundedAt}: ${thaiDateTime(refund.at)}`,
    `${L.refundReason}: ${refund.reason}`,
  ];
}

function renderShipping(order: Order): string {
  const { shipping } = order;
  return lines(
    `${L.carrier}: ${shipping.carrier} (${shipping.service})`,
    `${L.province}: ${shipping.province}`,
    `${L.shippingFee}: ${shippingFeeText(shipping.fee)}`,
    ...(shipping.surcharge === 0 ? [] : [`${L.surcharge}: ${baht(shipping.surcharge)}`]),
    `${L.trackingNumber}: ${shipping.tracking_no ?? "ยังไม่มี (ยังไม่ได้ส่งพัสดุ)"}`,
    ...(shipping.shipped_at === null ? [] : [`${L.shippedAt}: ${thaiDateTime(shipping.shipped_at)}`]),
    ...(shipping.estimated_delivery === null ? [] : [`${L.estimatedDelivery}: ${thaiDate(shipping.estimated_delivery)}`]),
    ...(shipping.delivered_at === null ? [] : [`${L.deliveredAt}: ${thaiDateTime(shipping.delivered_at)}`]),
  );
}

function renderTimeline(order: Order): string {
  const events = [...order.timeline].sort((left, right) => Date.parse(left.at) - Date.parse(right.at));
  return events.length > 0 ? lines(...events.map((entry) => `- ${thaiDateTime(entry.at)}: ${entry.event}`)) : "ยังไม่มีความเคลื่อนไหว";
}

function renderNotes(order: Order): string {
  return order.notes.length > 0 ? lines(...order.notes.map((note) => `- ${note}`)) : "ไม่มีหมายเหตุ";
}

function shippingFeeText(fee: number): string {
  return fee === 0 ? "ส่งฟรี (0 บาท)" : baht(fee);
}

function lines(...items: string[]): string {
  return items.join("\n");
}

/** The order's rendered sections as indexable documents (never searched; listed for admin browsing). */
export function orderSourceDocuments(order: Order): SourceDocument[] {
  return renderOrderSections(order).map((section) => ({
    sourceRef: section.source_ref,
    sourceType: "order",
    orderId: order.id,
    title: section.title,
    content: section.content,
  }));
}
