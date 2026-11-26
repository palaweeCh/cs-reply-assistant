import type { OrderStatus, SalesChannel } from "@cs/shared";
import { z } from "zod";

/**
 * The shop's order number: BT + YYMM + "-" + 4 digits ("BT2610-0142"). Also used to spot order
 * numbers in free text: a reply or a chat summary must never carry another shopper's order number.
 */
export const ORDER_NUMBER = /\bBT\d{4}-\d{4}\b/;
const ORDER_ID = /^BT\d{4}-\d{4}$/;
/**
 * Other numbers that identify one shopper's parcel or order: the carriers' tracking numbers
 * (ส่งไวเอ็กซ์เพรส SW…TH, ด่วนจี๋ DJ…, ม้าเร็วเดลิเวอรี่ MR-…, and พัสดุทันใจ PT…, the standard carrier
 * before 2026-08-01, still in past chats) and the marketplace's own order number.
 */
export const TRACKING_OR_MARKETPLACE_NUMBER = /\b(?:SW\d{9}TH|DJ\d{8}|MR-\d{6}|PT\d{9}|MPR[A-Z0-9]{8})\b/;

export const SALES_CHANNELS = ["website", "line", "marketplace"] as const satisfies readonly SalesChannel[];
export const ORDER_STATUSES = [
  "awaiting_payment",
  "paid",
  "packing",
  "shipped",
  "delivered",
  "delivery_failed",
  "returned_to_sender",
  "cancelled",
  "return_requested",
  "refunded",
] as const satisfies readonly OrderStatus[];

const OrderItemFileSchema = z
  .object({
    product_id: z.string().min(1),
    variant: z.string().nullable().default(null),
    qty: z.number().int().positive(),
    unit_price: z.number().nonnegative(),
  })
  .strict();

/** One order of data/orders.json (docs/DATA_FORMAT.md › orders). Unknown keys are rejected, never dropped silently. */
export const OrderFileSchema = z
  .object({
    id: z.string().regex(ORDER_ID),
    channel: z.enum(SALES_CHANNELS),
    status: z.enum(ORDER_STATUSES),
    ordered_at: z.iso.datetime({ offset: true }),
    items: z.array(OrderItemFileSchema).min(1),
    discounts: z.array(z.object({ label: z.string().min(1), amount: z.number().nonnegative() }).strict()).default([]),
    shipping: z
      .object({
        carrier: z.string().min(1),
        service: z.string().min(1),
        fee: z.number().nonnegative(),
        /** Remote-area surcharge, 0 when none. */
        surcharge: z.number().nonnegative(),
        province: z.string().min(1),
        tracking_no: z.string().nullable(),
        shipped_at: z.iso.datetime({ offset: true }).nullable(),
        delivered_at: z.iso.datetime({ offset: true }).nullable(),
        estimated_delivery: z.iso.date().nullable(),
      })
      .strict(),
    payment: z
      .object({
        method: z.enum(["promptpay", "bank_transfer", "card", "cod"]),
        status: z.enum(["unpaid", "paid", "refunded", "partially_refunded"]),
        paid_at: z.iso.datetime({ offset: true }).nullable(),
        pay_by: z.iso.datetime({ offset: true }).nullable(),
        /** A payment fee such as the COD fee, 0 when none. */
        fee: z.number().nonnegative(),
        /** Set for refunded and partially_refunded orders; `at` is null while the refund is pending. */
        refund: z
          .object({ amount: z.number().nonnegative(), at: z.iso.datetime({ offset: true }).nullable(), reason: z.string().min(1) })
          .strict()
          .nullable(),
      })
      .strict(),
    timeline: z.array(z.object({ at: z.iso.datetime({ offset: true }), event: z.string().min(1) }).strict()),
    notes: z.array(z.string()).default([]),
  })
  .strict();

export type OrderFile = z.infer<typeof OrderFileSchema>;
export type PaymentMethod = OrderFile["payment"]["method"];
export type PaymentStatus = OrderFile["payment"]["status"];

export interface OrderItem {
  productId: string;
  /** Resolved from data/products.json when the order is loaded. */
  productName: string;
  variant: string | null;
  qty: number;
  unitPrice: number;
}

/** Everything but the indexed columns, stored as orders.details. */
export interface OrderDetails {
  items: OrderItem[];
  discounts: OrderFile["discounts"];
  shipping: OrderFile["shipping"];
  payment: OrderFile["payment"];
  timeline: OrderFile["timeline"];
  notes: string[];
}

export interface Order extends OrderDetails {
  id: string;
  channel: SalesChannel;
  status: OrderStatus;
  orderedAt: string;
}

/**
 * An order with its product names resolved. Throws on an unknown product id, so a typo in the
 * data fails the seed instead of rendering an item with no name.
 */
export function orderFromFile(file: OrderFile, productNames: ReadonlyMap<string, string>): Order {
  const items = file.items.map((item) => {
    const productName = productNames.get(item.product_id);
    if (productName === undefined) throw new Error(`order ${file.id}: unknown product ${item.product_id}`);
    return { productId: item.product_id, productName, variant: item.variant, qty: item.qty, unitPrice: item.unit_price };
  });
  return {
    id: file.id,
    channel: file.channel,
    status: file.status,
    orderedAt: file.ordered_at,
    items,
    discounts: file.discounts,
    shipping: file.shipping,
    payment: file.payment,
    timeline: file.timeline,
    notes: file.notes,
  };
}

export interface OrderTotals {
  itemCount: number;
  subtotal: number;
  discount: number;
  shippingFee: number;
  surcharge: number;
  paymentFee: number;
  total: number;
}

/**
 * Items − discounts + shipping fee + remote-area surcharge + payment fee. Discounts never take the
 * items below 0.
 */
export function orderTotals(order: Pick<Order, "items" | "discounts" | "shipping" | "payment">): OrderTotals {
  const subtotal = order.items.reduce((sum, item) => sum + item.qty * item.unitPrice, 0);
  const discount = Math.min(
    subtotal,
    order.discounts.reduce((sum, entry) => sum + entry.amount, 0),
  );
  const { fee: shippingFee, surcharge } = order.shipping;
  const paymentFee = order.payment.fee;
  return {
    itemCount: order.items.reduce((sum, item) => sum + item.qty, 0),
    subtotal,
    discount,
    shippingFee,
    surcharge,
    paymentFee,
    total: subtotal - discount + shippingFee + surcharge + paymentFee,
  };
}
