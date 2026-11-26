// Shapes of the shop data the mock mirrors from data/ (see shopData.ts).
import type { OrderStatus, SalesChannel, SourceType } from "@cs/shared";

/** A searchable document as the server indexes it. */
export interface KnowledgeDoc {
  source_ref: string;
  source_type: SourceType;
  order_id: string | null;
  title: string;
  content: string;
}

/** The parts of data/company.json the mock uses. */
export interface MockCompany {
  name: string;
  product: string;
  product_en: string;
  support_hours: string;
  escalation: { topic: string; team: string; contact: string }[];
}

export type PaymentMethod = "promptpay" | "bank_transfer" | "card" | "cod";
export type PaymentStatus = "unpaid" | "paid" | "refunded" | "partially_refunded";

/** One order of data/orders.json. */
export interface MockOrder {
  id: string;
  channel: SalesChannel;
  status: OrderStatus;
  ordered_at: string;
  items: { product_id: string; variant: string | null; qty: number; unit_price: number }[];
  discounts: { label: string; amount: number }[];
  shipping: {
    carrier: string;
    service: string;
    fee: number;
    surcharge: number;
    province: string;
    tracking_no: string | null;
    shipped_at: string | null;
    delivered_at: string | null;
    estimated_delivery: string | null;
  };
  payment: {
    method: PaymentMethod;
    status: PaymentStatus;
    paid_at: string | null;
    pay_by: string | null;
    fee: number;
    refund: { amount: number; at: string | null; reason: string } | null;
  };
  timeline: { at: string; event: string }[];
  notes: string[];
}
