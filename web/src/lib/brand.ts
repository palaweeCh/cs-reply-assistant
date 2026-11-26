// The demo shop's name: the shop part of data/company.json "product" (lib.test.ts pins it, and index.html's title).
export const SHOP_NAME = "ใบเตยช็อป";
export const BRAND = "ผู้ช่วยตอบลูกค้า";

/** How an order (or no order) is named in tables and cards. */
export function orderLabel(orderId: string | null): string {
  return orderId ?? "ไม่ระบุคำสั่งซื้อ";
}
