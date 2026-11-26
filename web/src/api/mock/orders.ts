// The shop's orders for mock mode, mirrored from data/orders.json with the sections the server renders
// (shopData.ts). No personal data: destination province only.
import type { OrderDetail, OrderSection, OrderSummary } from "@cs/shared";
import { ORDER_STATUS_LABEL } from "../../lib/labels";
import { SUGGESTED } from "./shop";
import { ORDERS, ORDER_SECTIONS } from "./shopData";
import type { MockOrder } from "./shopTypes";

export type { MockOrder, PaymentMethod, PaymentStatus } from "./shopTypes";

export const MOCK_ORDERS: MockOrder[] = ORDERS;

/** Totals as the server computes them: discounts never exceed the items, fees are added on top. */
export function orderTotal(o: MockOrder): number {
  const subtotal = o.items.reduce((sum, i) => sum + i.qty * i.unit_price, 0);
  const discount = Math.min(
    subtotal,
    o.discounts.reduce((sum, d) => sum + d.amount, 0),
  );
  return subtotal - discount + o.shipping.fee + o.shipping.surcharge + o.payment.fee;
}

/** The order as Thai text sections, word for word as the server renders them. */
export function renderOrderSections(o: MockOrder): OrderSection[] {
  const sections = ORDER_SECTIONS[o.id];
  if (!sections) throw new Error(`no sections for order ${o.id}`);
  return sections;
}

export function toOrderSummary(o: MockOrder): OrderSummary {
  return {
    id: o.id,
    channel: o.channel,
    status: o.status,
    status_label: ORDER_STATUS_LABEL[o.status],
    ordered_at: new Date(o.ordered_at).toISOString(),
    item_count: o.items.reduce((sum, i) => sum + i.qty, 0),
    total_thb: orderTotal(o),
  };
}

export function toOrderDetail(o: MockOrder): OrderDetail {
  return { ...toOrderSummary(o), sections: renderOrderSections(o) };
}

export function findOrder(id: string | null): MockOrder | undefined {
  return id === null ? undefined : MOCK_ORDERS.find((o) => o.id === id);
}

/** Newest first, like GET /api/orders. */
export function ordersNewestFirst(): MockOrder[] {
  return [...MOCK_ORDERS].sort((a, b) => Date.parse(b.ordered_at) - Date.parse(a.ordered_at));
}

/** An order's own suggested questions, as the server answers: the order's list in the data, or none. */
export function orderSuggestions(orderId: string): string[] {
  return SUGGESTED[orderId] ?? [];
}
