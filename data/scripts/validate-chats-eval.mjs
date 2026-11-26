#!/usr/bin/env node
// Validates data/orders.json, data/chats/chats.json and data/eval/questions.json for the ใบเตยช็อป demo
// (docs/DATA_FORMAT.md). Dependency-free (Node 22).
// Usage: node data/scripts/validate-chats-eval.mjs   (exits 1 on any error; warnings do not fail)

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");

const AS_OF_END = "2026-10-28T23:59:59+07:00";
const CHAT_TOTAL = 150;
const PENDING_TOTAL = 20;
const EVAL_COUNTS = {
  product: 10, policy: 14, faq: 10, order_specific: 14, cross_order_trap: 6, chat_knowledge: 8, not_found: 8, pii_in_question: 6,
};
const EVAL_TOTAL = Object.values(EVAL_COUNTS).reduce((sum, n) => sum + n, 0);
const CHAT_DATE_RANGE = ["2025-11-01", "2026-10-27"];
const SALES_CHANNELS = ["website", "line", "marketplace"];
const ORDER_STATUSES = [
  "awaiting_payment", "paid", "packing", "shipped", "delivered", "delivery_failed", "returned_to_sender", "cancelled",
  "return_requested", "refunded",
];
const PAYMENT_METHODS = ["promptpay", "bank_transfer", "card", "cod"];
const PAYMENT_STATUSES = ["unpaid", "paid", "refunded", "partially_refunded"];
const ORDER_SECTIONS = ["summary", "items", "payment", "shipping", "timeline", "notes"];
const QUALITIES = ["good", "outdated", "wrong"];
const PII_TYPES = ["name", "phone", "national_id", "email", "bank_account", "address"];
const TITLES = /^(?:นางสาว|นาง|นาย|น\.ส\.|คุณ)/;

// Shop rules (data-core, data/manual): the orders must agree with them.
const RULES = {
  freeShippingMin: 699, // website and LINE, after discounts
  standard: { carrier: "ส่งไวเอ็กซ์เพรส", service: "ส่งธรรมดา", fee: 45, tracking: /^SW\d{9}TH$/ },
  express: { carrier: "ด่วนจี๋", service: "ส่งด่วนวันถัดไป", fee: 90, freeFee: 45, tracking: /^DJ\d{8}$/, provinces: ["กรุงเทพมหานคร", "นนทบุรี", "ปทุมธานี", "สมุทรปราการ"] },
  sameDay: { carrier: "ม้าเร็วเดลิเวอรี่", service: "ส่งด่วนภายในวัน", fee: 150, tracking: /^MR-\d{6}$/, provinces: ["กรุงเทพมหานคร"] },
  marketplaceShipping: 45,
  splitPreorderFee: 45, // second parcel when a pre-order is shipped separately (services.md › preorder)
  bulkyFee: 100,
  remoteFee: 50,
  codFee: 30,
  codMax: 5000,
  coupons: {
    WELCOME100: { amount: 100, min: 500 },
    PETLOVE50: { amount: 50, min: 500, category: "pet" },
    SHIPFREE: { min: 299, freeShipping: true },
    BAITOEY1111: { date: "2026-11-11" },
  },
};
const ORDER_NUMBER = /\bBT\d{4}-\d{4}\b/g;
// Carriers' tracking numbers (PT… is the standard carrier before 2026-08-01) and marketplace order numbers.
const TRACKING_NUMBER = /\b(?:SW\d{9}TH|PT\d{9}|DJ\d{8}|MR-\d{6}|MPR[A-Z0-9]{8})\b/g;

// Chat-only topics: the resolution exists only in past chats (data/CHAT_ONLY_TOPICS.md).
const CHAT_ONLY_TOPICS = [
  "promptpay-amount-satang-mismatch", "airfryer-e1-basket", "cat-fountain-pump-noise", "gan-charger-port-split",
  "linen-shirt-shrinkage", "earbuds-one-side", "express-first-scan-next-morning", "hairdryer-overheat-cutout",
];

const errors = [];
const warnings = [];
const err = (where, msg) => {
  errors.push(`${where}: ${msg}`);
};
const warn = (where, msg) => {
  warnings.push(`${where}: ${msg}`);
};
const isStr = (v) => typeof v === "string" && v.trim().length > 0;
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
// Same normalisation as the eval runner (server/src/eval/metrics.ts): NFC, no whitespace, lower case.
const norm = (s) => s.normalize("NFC").replace(/\s+/g, "").toLowerCase();
const bump = (m, k) => (m[k] = (m[k] ?? 0) + 1);

// ---------- knowledge sources ----------

const productsFile = readJson(join(DATA_DIR, "products.json"));
const products = productsFile.products;
const productById = Object.fromEntries(products.map((p) => [p.id, p]));

const manualSections = {};
if (existsSync(join(DATA_DIR, "manual"))) {
  for (const f of readdirSync(join(DATA_DIR, "manual")).filter((f) => f.endsWith(".md"))) {
    const fileId = basename(f, ".md");
    let current = null;
    for (const line of readFileSync(join(DATA_DIR, "manual", f), "utf8").split("\n")) {
      const m = line.match(/^## (.+?)\s*\{#([a-z0-9-]+)\}\s*$/);
      if (m) {
        current = `manual:${fileId}#${m[2]}`;
        manualSections[current] = `${m[1]}\n`;
      } else if (/^# /.test(line)) current = null;
      else if (current) manualSections[current] += `${line}\n`;
    }
  }
}
const faq = existsSync(join(DATA_DIR, "faq.json")) ? readJson(join(DATA_DIR, "faq.json")) : [];
const faqById = Object.fromEntries(faq.map((f) => [f.id, f]));

// ---------- orders ----------

const orders = readJson(join(DATA_DIR, "orders.json"));
const orderById = {};
const ymd = (iso) => iso.slice(0, 10);
const plusHours = (iso, h) => {
  const t = Date.parse(iso) + h * 3_600_000 + 7 * 3_600_000;
  return `${new Date(t).toISOString().slice(0, 16)}:00+07:00`;
};

function expectedUnitPrice(p, variant, orderedAt) {
  const v = variant === null ? null : p.variants.find((x) => x.name === variant);
  const base = v?.price ?? p.price;
  const sale = v && v.price !== null ? v.sale_price : p.sale_price;
  const onSale = sale !== null && p.sale_start && ymd(orderedAt) >= p.sale_start && ymd(orderedAt) <= p.sale_end;
  return onSale ? sale : base;
}

function orderTotal(o) {
  const items = o.items.reduce((s, i) => s + i.qty * i.unit_price, 0);
  const discounts = o.discounts.reduce((s, d) => s + d.amount, 0);
  return items - discounts + o.shipping.fee + o.shipping.surcharge + o.payment.fee;
}

// Server wording (server/src/orders/thai-format.ts): Buddhist-era short dates and baht with commas.
const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const thaiDate = (s) => {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return `${d} ${TH_MONTH[m - 1]} ${y + 543}`;
};
const thaiDateTime = (s) => `${thaiDate(s)} เวลา ${s.slice(11, 16)} น.`;
const baht = (n) => `${n.toLocaleString("en-US")} บาท`;

// Text of an order section as the answer model sees it: the JSON values plus the same lines and labels
// server/src/orders/render-order.ts renders.
const STATUS_LABELS = {
  awaiting_payment: "รอชำระเงิน", paid: "ชำระเงินแล้ว", packing: "กำลังแพ็ก", shipped: "จัดส่งแล้ว", delivered: "จัดส่งสำเร็จ",
  delivery_failed: "จัดส่งไม่สำเร็จ", returned_to_sender: "พัสดุตีกลับ", cancelled: "ยกเลิก", return_requested: "ขอคืนสินค้า",
  refunded: "คืนเงินแล้ว",
};
const METHOD_LABELS = { promptpay: "พร้อมเพย์ QR", bank_transfer: "โอนเงินเข้าบัญชีร้าน", card: "บัตรเครดิต/เดบิต", cod: "เก็บเงินปลายทาง" };
const PAY_STATUS_LABELS = { unpaid: "ยังไม่ได้ชำระ", paid: "ชำระแล้ว", refunded: "คืนเงินแล้ว", partially_refunded: "คืนเงินบางส่วนแล้ว" };
function orderSectionText(o, section) {
  const s = o.shipping;
  const p = o.payment;
  const fee = s.fee === 0 ? "ส่งฟรี (0 บาท)" : baht(s.fee);
  const rendered = {
    summary: [`เลขคำสั่งซื้อ: ${o.id}`, `วันที่สั่งซื้อ: ${thaiDateTime(o.ordered_at)}`, `สถานะคำสั่งซื้อ: ${STATUS_LABELS[o.status]}`, `ยอดรวมทั้งสิ้น: ${baht(orderTotal(o))}`],
    items: [
      ...o.items.map((i) => `- ${productById[i.product_id]?.name ?? ""}${i.variant === null ? "" : ` (${i.variant})`} จำนวน ${i.qty} ชิ้น ราคาชิ้นละ ${baht(i.unit_price)} รวม ${baht(i.qty * i.unit_price)}`),
      ...o.discounts.map((d) => `ส่วนลด ${d.label}: ลด ${baht(d.amount)}`),
      `ค่าจัดส่ง: ${fee}`, ...(s.surcharge ? [`ค่าส่งพื้นที่ห่างไกล: ${baht(s.surcharge)}`] : []),
      ...(p.fee ? [`ค่าธรรมเนียม${METHOD_LABELS[p.method]}: ${baht(p.fee)}`] : []), `ยอดรวมทั้งสิ้น: ${baht(orderTotal(o))}`,
    ],
    payment: [
      `วิธีชำระเงิน: ${METHOD_LABELS[p.method]}`, `สถานะการชำระเงิน: ${PAY_STATUS_LABELS[p.status]}`,
      ...(p.paid_at ? [`ชำระเงินเมื่อ: ${thaiDateTime(p.paid_at)}`] : []), ...(p.pay_by ? [`ต้องชำระภายใน: ${thaiDateTime(p.pay_by)}`] : []),
      ...(p.refund ? [`ยอดคืนเงิน: ${baht(p.refund.amount)}`, ...(p.refund.at ? [`คืนเงินเมื่อ: ${thaiDateTime(p.refund.at)}`] : []), `เหตุผลการคืนเงิน: ${p.refund.reason}`] : []),
    ],
    shipping: [
      `ขนส่ง: ${s.carrier} (${s.service})`, `จังหวัดปลายทาง: ${s.province}`, `ค่าจัดส่ง: ${fee}`,
      ...(s.surcharge ? [`ค่าส่งพื้นที่ห่างไกล: ${baht(s.surcharge)}`] : []), `เลขพัสดุ: ${s.tracking_no ?? "ยังไม่มี (ยังไม่ได้ส่งพัสดุ)"}`,
      ...(s.shipped_at ? [`ส่งพัสดุเมื่อ: ${thaiDateTime(s.shipped_at)}`] : []), ...(s.estimated_delivery ? [`กำหนดถึงโดยประมาณ: ${thaiDate(s.estimated_delivery)}`] : []),
      ...(s.delivered_at ? [`ส่งถึงปลายทางเมื่อ: ${thaiDateTime(s.delivered_at)}`] : []),
    ],
    timeline: o.timeline.map((e) => `- ${thaiDateTime(e.at)}: ${e.event}`),
    notes: o.notes.map((n) => `- ${n}`),
  }[section];
  return rendered.join("\n");
}

// Text of a product document as server/src/products/product.ts renders it (prices, sale period, stock).
const STOCK_LABELS = { in_stock: "มีสินค้า", low_stock: "ใกล้หมด", out_of_stock: "สินค้าหมด", preorder: "พรีออเดอร์", discontinued: "เลิกจำหน่าย" };
const stockText = (stock, date) => (date === null ? STOCK_LABELS[stock] : `${STOCK_LABELS[stock]} ${stock === "preorder" ? "คาดว่าจะจัดส่งได้" : "คาดว่าสินค้าจะเข้า"} ${thaiDate(date)}`);
const priceText = (price, sale) => (sale === null ? baht(price) : `ปกติ ${baht(price)} ลดเหลือ ${baht(sale)}`);
function productText(p) {
  const prices = p.variants.length === 0
    ? [`ราคา: ${priceText(p.price, p.sale_price)}`]
    : p.variants.map((v) => `- ${v.name}: ${priceText(v.price ?? p.price, v.price === null ? (v.sale_price ?? p.sale_price) : v.sale_price)} (${stockText(v.stock, v.restock_date)})`);
  return [
    `ชื่อสินค้า: ${p.name}`, ...prices,
    ...(p.sale_label && p.sale_start ? [`โปรโมชัน: ${p.sale_label} ตั้งแต่ ${thaiDate(p.sale_start)} ถึง ${thaiDate(p.sale_end)}`] : []),
    `สต็อก: ${stockText(p.stock, p.restock_date)}`,
    ...(p.bundle_items ? [`สินค้าในชุด: ${p.bundle_items.map((id) => productById[id]?.name ?? id).join(", ")}`] : []),
    `รายละเอียด: ${p.description}`, ...Object.entries(p.specs).map(([k, v]) => `${k}: ${v}`),
    ...(p.usage ? [`วิธีใช้: ${p.usage}`] : []), ...(p.care ? [`การดูแลรักษา: ${p.care}`] : []),
    ...(p.warranty ? [`การรับประกัน: ${p.warranty.months} เดือน ${p.warranty.details}`] : []),
    ...(p.shelf_life ? [`อายุสินค้าและการเก็บรักษา: ${p.shelf_life.unopened} ${p.shelf_life.after_opening} ${p.shelf_life.storage}`] : []),
    ...(p.allergens ? [`สารก่อภูมิแพ้: ${p.allergens}`] : []), `เงื่อนไขการคืน: ${p.return_note}`,
  ].join("\n");
}

const ORDER_KEYS = ["id", "channel", "status", "ordered_at", "items", "discounts", "shipping", "payment", "timeline", "notes"];
const SHIPPING_KEYS = ["carrier", "service", "fee", "surcharge", "province", "tracking_no", "shipped_at", "delivered_at", "estimated_delivery"];
const PAYMENT_KEYS = ["method", "status", "paid_at", "pay_by", "fee", "refund"];
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+07:00$/;
// Personal data must never appear in orders: phones, emails, ids, account numbers, house numbers.
const ORDER_PII = [
  /(?<![\dA-Z-])0[2689]\d?[- ]?\d{3}[- ]?\d{4}(?!\d)/, /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\./, /(?<!\d)\d{13}(?!\d)/,
  /\d-\d{4}-\d{5}-\d{2}-\d/, /\d{3}-\d-\d{5}-\d/, /บ้านเลขที่|หมู่ที่|หมู่ \d|ซอย|ถนน|แขวง|ตำบล|อำเภอ|(?<![ก-๙.])ต\.(?!ค\.)|(?<![ก-๙.])อ\./,
];
const orderStats = { status: {}, channel: {}, method: {}, paymentStatus: {}, edge: new Set() };

if (!Array.isArray(orders)) err("orders.json", "must be an array");
else {
  for (const [i, o] of orders.entries()) {
    const where = `orders[${i}] ${o?.id ?? ""}`;
    for (const k of Object.keys(o)) if (!ORDER_KEYS.includes(k)) err(where, `unknown key ${k}`);
    for (const k of ORDER_KEYS) if (!(k in o)) err(where, `missing key ${k}`);
    if (!/^BT\d{4}-\d{4}$/.test(o.id ?? "")) err(where, "id must look like BT2610-0142");
    else if (o.id.slice(2, 6) !== `${o.ordered_at?.slice(2, 4)}${o.ordered_at?.slice(5, 7)}`) err(where, "id YYMM must match ordered_at");
    if (orderById[o.id]) err(where, "duplicate id");
    orderById[o.id] = o;
    if (!SALES_CHANNELS.includes(o.channel)) err(where, `channel must be one of ${SALES_CHANNELS.join("/")}`);
    if (!ORDER_STATUSES.includes(o.status)) err(where, `unknown status ${o.status}`);
    if (!ISO.test(o.ordered_at ?? "") || o.ordered_at > AS_OF_END) err(where, "ordered_at must be ISO +07:00 and not after the as-of date");
    const s = o.shipping ?? {};
    const pay = o.payment ?? {};
    for (const k of Object.keys(s)) if (!SHIPPING_KEYS.includes(k)) err(where, `shipping: unknown key ${k}`);
    for (const k of SHIPPING_KEYS) if (!(k in s)) err(where, `shipping: missing key ${k}`);
    for (const k of Object.keys(pay)) if (!PAYMENT_KEYS.includes(k)) err(where, `payment: unknown key ${k}`);
    for (const k of PAYMENT_KEYS) if (!(k in pay)) err(where, `payment: missing key ${k}`);

    // items and prices
    let subtotal = 0;
    for (const item of o.items ?? []) {
      const p = productById[item.product_id];
      if (!p) {
        err(where, `unknown product ${item.product_id}`);
        continue;
      }
      if (p.variants.length > 0 && !p.variants.some((v) => v.name === item.variant)) err(where, `${p.id}: variant "${item.variant}" is not one of ${p.variants.map((v) => v.name).join(" / ")}`);
      if (p.variants.length === 0 && item.variant !== null) err(where, `${p.id} has no variants; variant must be null`);
      if (!Number.isInteger(item.qty) || item.qty < 1) err(where, `${p.id}: qty must be a positive integer`);
      const expected = expectedUnitPrice(p, item.variant, o.ordered_at);
      if (item.unit_price !== expected) err(where, `${p.id}: unit_price ${item.unit_price}, expected ${expected} on ${ymd(o.ordered_at)}`);
      subtotal += item.qty * item.unit_price;
    }
    if ((o.items ?? []).length === 0) err(where, "no items");

    // discounts and coupons
    const discountTotal = (o.discounts ?? []).reduce((sum, d) => sum + d.amount, 0);
    let shipFreeCoupon = false;
    for (const d of o.discounts ?? []) {
      if (!isStr(d.label) || !(d.amount > 0)) err(where, "discount needs a label and a positive amount");
      const code = Object.keys(RULES.coupons).find((c) => d.label.includes(c));
      if (!code) continue;
      const rule = RULES.coupons[code];
      orderStats.edge.add("coupon");
      if (o.channel === "marketplace") err(where, `coupon ${code} cannot be used on the marketplace`);
      if (rule.date && ymd(o.ordered_at) !== rule.date) err(where, `${code} is valid only on ${rule.date}`);
      const eligible = o.items.filter((i) => !productById[i.product_id]?.final_sale && !productById[i.product_id]?.bundle_items
        && (!rule.category || productById[i.product_id]?.category === rule.category));
      const eligibleTotal = eligible.reduce((sum, i) => sum + i.qty * i.unit_price, 0);
      if (rule.min && eligibleTotal < rule.min) err(where, `${code} needs ${rule.min} ฿ of eligible items (has ${eligibleTotal})`);
      if (rule.amount && d.amount !== rule.amount) err(where, `${code} discount must be ${rule.amount}`);
      if (rule.freeShipping) {
        shipFreeCoupon = true;
        if (d.amount !== RULES.standard.fee) err(where, `${code} is shown as a ${RULES.standard.fee} ฿ discount`);
      }
    }

    // shipping fee
    const afterDiscount = subtotal - discountTotal;
    const member = (o.notes ?? []).some((n) => /สมาชิกระดับ (Silver|Gold)/.test(n));
    const freeStandard = o.channel !== "marketplace" && (afterDiscount >= RULES.freeShippingMin || member);
    const bulky = o.items.reduce((sum, i) => sum + (productById[i.product_id]?.bulky ? RULES.bulkyFee * i.qty : 0), 0);
    const service = [RULES.standard, RULES.express, RULES.sameDay].find((r) => r.carrier === s.carrier && r.service === s.service);
    if (!service) err(where, `unknown carrier/service ${s.carrier} / ${s.service}`);
    else {
      let base;
      if (service === RULES.standard) {
        base = o.channel === "marketplace" ? RULES.marketplaceShipping : shipFreeCoupon ? RULES.standard.fee : freeStandard ? 0 : RULES.standard.fee;
      } else if (service === RULES.express) base = freeStandard ? RULES.express.freeFee : RULES.express.fee;
      else base = RULES.sameDay.fee;
      const splitPreorder = o.items.some((i) => productById[i.product_id]?.tags?.includes("พรีออเดอร์"))
        && (o.notes ?? []).some((n) => n.includes("แยกส่ง"));
      if (splitPreorder) base += RULES.splitPreorderFee;
      if (s.fee !== base + bulky) err(where, `shipping fee ${s.fee}, expected ${base + bulky} (base ${base} + bulky ${bulky})`);
      if (service.provinces && !service.provinces.includes(s.province)) err(where, `${s.carrier} delivers only to ${service.provinces.join(", ")}`);
      if (s.tracking_no !== null && !service.tracking.test(s.tracking_no)) err(where, `tracking ${s.tracking_no} does not match ${s.carrier}'s format`);
      if (bulky > 0) orderStats.edge.add("bulky");
    }
    if (![0, RULES.remoteFee].includes(s.surcharge)) err(where, `surcharge must be 0 or ${RULES.remoteFee}`);
    if (s.surcharge > 0) {
      orderStats.edge.add("remote_surcharge");
      if (!(o.notes ?? []).some((n) => n.includes("พื้นที่ห่างไกล"))) err(where, "a remote-area surcharge needs a note saying พื้นที่ห่างไกล");
    }
    if (!isStr(s.province)) err(where, "shipping.province is required");

    // payment
    if (!PAYMENT_METHODS.includes(pay.method)) err(where, `unknown payment method ${pay.method}`);
    if (!PAYMENT_STATUSES.includes(pay.status)) err(where, `unknown payment status ${pay.status}`);
    const total = orderTotal(o);
    if (pay.method === "cod") {
      if (pay.fee !== RULES.codFee) err(where, `COD fee must be ${RULES.codFee}`);
      if (total > RULES.codMax) err(where, `COD orders must be ≤ ${RULES.codMax} ฿ (total ${total})`);
      if (service === RULES.sameDay) err(where, "no COD with same-day delivery");
      if (o.items.some((i) => productById[i.product_id]?.tags?.includes("พรีออเดอร์"))) err(where, "no COD for pre-order items");
    } else if (pay.fee !== 0) err(where, "payment.fee is 0 except for COD");
    if (["paid", "refunded", "partially_refunded"].includes(pay.status) && pay.method !== "cod" && !ISO.test(pay.paid_at ?? "")) err(where, "paid orders need paid_at");
    if (pay.status === "unpaid" && pay.paid_at !== null) err(where, "unpaid orders have no paid_at");
    if (o.status === "awaiting_payment") {
      if (pay.status !== "unpaid") err(where, "awaiting_payment must be unpaid");
      if (pay.pay_by !== plusHours(o.ordered_at, 24)) err(where, `pay_by must be 24 h after ordered_at (${plusHours(o.ordered_at, 24)})`);
    }
    if (["refunded", "partially_refunded"].includes(pay.status)) {
      if (!isObj(pay.refund) || !(pay.refund.amount > 0) || !ISO.test(pay.refund.at ?? "") || !isStr(pay.refund.reason)) err(where, "refunds need refund {amount, at, reason}");
      else if (pay.refund.amount > total) err(where, `refund ${pay.refund.amount} exceeds the total ${total}`);
      if (pay.status === "partially_refunded") orderStats.edge.add("partial_refund");
    } else if (pay.refund !== null) err(where, "refund must be null unless the payment is refunded or partially refunded");

    // status vs shipping data
    const shippedStatuses = ["shipped", "delivered", "delivery_failed", "returned_to_sender", "return_requested"];
    if (shippedStatuses.includes(o.status) && (!s.tracking_no || !s.shipped_at)) err(where, `${o.status} needs tracking_no and shipped_at`);
    if (["awaiting_payment", "paid", "packing", "cancelled"].includes(o.status) && (s.tracking_no || s.shipped_at)) err(where, `${o.status} has no tracking yet`);
    if (["delivered", "return_requested"].includes(o.status) && !s.delivered_at) err(where, `${o.status} needs delivered_at`);
    if (["shipped", "delivery_failed", "returned_to_sender"].includes(o.status) && s.delivered_at) err(where, `${o.status} cannot have delivered_at`);
    const times = [o.ordered_at, pay.paid_at, s.shipped_at, s.delivered_at].filter(Boolean);
    if (times.some((x, j) => j > 0 && x < times[j - 1])) err(where, "ordered_at ≤ paid_at ≤ shipped_at ≤ delivered_at");
    if (times.some((x) => x > AS_OF_END)) err(where, "a date is after the as-of date");

    // timeline and notes
    const tl = o.timeline ?? [];
    if (tl.length === 0 || tl[0].at !== o.ordered_at) err(where, "timeline must start at ordered_at");
    if (tl.some((e, j) => !ISO.test(e.at) || !isStr(e.event) || (j > 0 && e.at < tl[j - 1].at))) err(where, "timeline events must be ISO-dated, non-empty and in order");
    const allText = JSON.stringify(o);
    for (const re of ORDER_PII) if (re.test(allText.replace(/"province":"[^"]*"/, ""))) err(where, `personal data pattern ${re} found in the order`);
    if ((o.notes ?? []).some((n) => /ส่งเป็น 2 กล่อง|ส่งแยก|แยกส่ง/.test(n))) orderStats.edge.add("split_shipment");
    const eta = s.estimated_delivery;
    if (["awaiting_payment", "cancelled"].includes(o.status) && eta !== null) err(where, `${o.status} has no estimated_delivery`);
    if (eta !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(eta) || eta < ymd(o.ordered_at) || (s.shipped_at && eta < ymd(s.shipped_at)))) {
      err(where, `estimated_delivery ${eta} must be YYYY-MM-DD, on or after the order and handover dates`);
    }
    if (o.items.some((i) => productById[i.product_id]?.tags?.includes("พรีออเดอร์"))) orderStats.edge.add("pre_order");
    if (o.status === "returned_to_sender" && pay.method === "cod") orderStats.edge.add("cod_refused");
    if (o.status === "delivery_failed" && (o.notes ?? []).some((n) => n.includes("ที่อยู่"))) orderStats.edge.add("wrong_address");

    bump(orderStats.status, o.status);
    bump(orderStats.channel, o.channel);
    bump(orderStats.method, pay.method);
    bump(orderStats.paymentStatus, pay.status);
  }
  for (const [label, list, seen] of [
    ["status", ORDER_STATUSES, orderStats.status], ["channel", SALES_CHANNELS, orderStats.channel],
    ["payment method", PAYMENT_METHODS, orderStats.method], ["payment status", PAYMENT_STATUSES, orderStats.paymentStatus],
  ]) {
    for (const v of list) if (!seen[v]) err("orders.json", `no order with ${label} ${v}`);
  }
  for (const edge of ["partial_refund", "pre_order", "coupon", "cod_refused", "wrong_address", "split_shipment", "remote_surcharge"]) {
    if (!orderStats.edge.has(edge)) err("orders.json", `no order covers the edge case ${edge}`);
  }
}

// ---------- chats ----------

const chats = existsSync(join(DATA_DIR, "chats", "chats.json")) ? readJson(join(DATA_DIR, "chats", "chats.json")) : [];
const chatById = {};
const chatText = (c) => c.messages.map((m) => m.text).join("\n");
const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";
const arabic = (s) => [...s].map((ch) => (THAI_DIGITS.includes(ch) ? String(THAI_DIGITS.indexOf(ch)) : ch)).join("");

function validNationalId(value) {
  const d = arabic(value).replace(/[-. ]/g, "");
  if (!/^\d{13}$/.test(d)) return false;
  const sum = [...d.slice(0, 12)].reduce((s, x, i) => s + Number(x) * (13 - i), 0);
  return (11 - (sum % 11)) % 10 === Number(d[12]);
}
const PII_SHAPE = {
  name: (v) => /^[฀-๿A-Za-z]{2,}$/.test(v) && !TITLES.test(v),
  phone: (v) => /\d|[๐-๙]/.test(v) && arabic(v).replace(/\D/g, "").length >= 9,
  national_id: (v) => validNationalId(v),
  email: (v) => /^[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+\.)+example$/i.test(v),
  bank_account: (v) => /^(?:\d{3}-\d-\d{5}-\d|\d{10,12})$/.test(v),
  address: (v) => v.length >= 15 && /\d|[๐-๙]/.test(v),
};
const stats = { channel: {}, quality: {}, pii: {}, piiChats: 0, pending: 0, hard: 0, topics: {} };

const CHAT_KEYS = ["id", "channel", "started_at", "customer", "messages", "_ground_truth"];
if (!Array.isArray(chats)) err("chats.json", "must be an array");
else {
  if (chats.length !== CHAT_TOTAL) err("chats.json", `expected ${CHAT_TOTAL} chats, found ${chats.length}`);
  for (const [i, c] of chats.entries()) {
    const where = `chats[${i}] ${c?.id ?? ""}`;
    for (const k of Object.keys(c)) if (!CHAT_KEYS.includes(k)) err(where, `unknown key ${k}`);
    if (!/^chat-\d{4}$/.test(c?.id ?? "")) err(where, "id must look like chat-0001");
    if (chatById[c.id]) err(where, "duplicate id");
    chatById[c.id] = c;
    if (!SALES_CHANNELS.includes(c.channel)) err(where, `channel must be one of ${SALES_CHANNELS.join("/")}`);
    if (!ISO.test(c.started_at ?? "")) err(where, "started_at must be ISO with +07:00");
    else if (c.started_at.slice(0, 10) < CHAT_DATE_RANGE[0] || c.started_at.slice(0, 10) > CHAT_DATE_RANGE[1]) err(where, `started_at outside ${CHAT_DATE_RANGE.join("..")}`);
    if (!isStr(c.customer?.name) || !TITLES.test(c.customer.name)) err(where, "customer.name must be a display name with a title");
    const msgs = c.messages ?? [];
    if (msgs.length < 2 || msgs.length > 8) err(where, `has ${msgs.length} messages (expected 2–8)`);
    msgs.forEach((m, j) => {
      if (!["customer", "agent"].includes(m.from)) err(where, `messages[${j}].from invalid`);
      if (!isStr(m.text)) err(where, `messages[${j}].text empty`);
      if (!ISO.test(m.at ?? "")) err(where, `messages[${j}].at must be ISO with +07:00`);
      if (j > 0 && m.at < msgs[j - 1].at) err(where, `messages[${j}] is earlier than the previous message`);
    });
    if (msgs[0]?.from !== "customer") err(where, "first message must come from the customer");
    if (msgs[0]?.at !== c.started_at) err(where, "started_at must equal the first message time");

    const gt = c._ground_truth;
    if (!isObj(gt)) {
      err(where, "_ground_truth missing");
      continue;
    }
    if (!QUALITIES.includes(gt.quality)) err(where, `quality must be one of ${QUALITIES.join("/")}`);
    if (!isStr(gt.topic)) err(where, "topic is empty");
    if (typeof gt.leave_pending !== "boolean") err(where, "leave_pending must be a boolean");
    const text = chatText(c);
    const seen = new Set();
    for (const p of gt.pii ?? []) {
      if (!PII_TYPES.includes(p.type)) err(where, `pii type ${p.type} unknown`);
      if (p.difficulty !== undefined && p.difficulty !== "hard") err(where, 'pii difficulty must be "hard" when present');
      if (p.difficulty === "hard") stats.hard++;
      if (!isStr(p.value)) err(where, "pii value empty");
      else if (!text.includes(p.value)) err(where, `planted ${p.type} "${p.value}" does not appear in the messages`);
      else if (PII_SHAPE[p.type] && !PII_SHAPE[p.type](p.value)) err(where, `planted ${p.type} "${p.value}" has an invalid format${p.type === "national_id" ? " or checksum" : ""}`);
      const key = `${p.type}\n${p.value}`;
      if (seen.has(key)) err(where, `pii ${p.type} "${p.value}" listed twice`);
      seen.add(key);
      bump(stats.pii, p.type);
    }
    // Case details (order and tracking numbers, case dates and amounts) must be listed so summaries can drop them.
    if (!Array.isArray(gt.case_values)) err(where, "case_values must be an array");
    for (const v of gt.case_values ?? []) if (!text.includes(v)) err(where, `case value "${v}" does not appear in the messages`);
    for (const re of [ORDER_NUMBER, TRACKING_NUMBER]) {
      for (const m of text.matchAll(re)) {
        if (!(gt.case_values ?? []).includes(m[0])) err(where, `${m[0]} appears in the chat but is not in case_values`);
        if (orderById[m[0]]) err(where, `${m[0]} is a real order in orders.json; past chats use historical numbers only`);
      }
    }
    for (const m of text.matchAll(/[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+\.)+[A-Za-z]{2,}/g)) {
      if (!m[0].toLowerCase().endsWith(".example")) err(where, `email outside .example: ${m[0]}`);
    }
    bump(stats.channel, c.channel);
    bump(stats.quality, gt.quality);
    bump(stats.topics, gt.topic);
    if ((gt.pii ?? []).length > 0) stats.piiChats++;
    if (gt.leave_pending) stats.pending++;
  }
  if (stats.pending !== PENDING_TOTAL) err("chats.json", `leave_pending on ${stats.pending} chats (expected ${PENDING_TOTAL})`);
  for (const topic of CHAT_ONLY_TOPICS) {
    const good = chats.filter((c) => c._ground_truth?.topic === topic && c._ground_truth.quality === "good" && !c._ground_truth.leave_pending);
    const bad = chats.filter((c) => c._ground_truth?.topic === topic && c._ground_truth.quality !== "good");
    if (good.length < 3) err("chats.json", `chat-only topic ${topic}: ${good.length} approved good chats (expected ≥ 3)`);
    if (bad.length < 1) err("chats.json", `chat-only topic ${topic}: no wrong/outdated chat`);
  }
}

// ---------- eval ----------

const evalPath = join(DATA_DIR, "eval", "questions.json");
const evalItems = existsSync(evalPath) ? readJson(evalPath) : [];
const evalStats = {};
const CS_SIDE_PHRASING = /ลูกค้าถาม|ลูกค้าบอก|บอกเรา|แจ้งเรา|ทีมไหน|ส่งต่อ/;
const PII_IN_TEXT = [
  /(?<!\d)0[689]\d-?\d{3}-?\d{4}(?!\d)/, /\+66 ?[689]/, /\d-\d{4}-\d{5}-\d{2}-\d/, /(?<!\d)\d{13}(?!\d)/,
  /@[a-z0-9-]+\.example/i, /(?:นางสาว|นาย|นาง|น\.ส\.|คุณ)[฀-๿]{2,}/, /\d+\/\d+|หมู่ \d|ซอย|ถนน|แขวง|ตำบล|ต\./,
];

function sourceText(ref, item, where) {
  if (ref.startsWith("manual:")) {
    if (!(ref in manualSections)) return err(where, `unknown manual section ${ref}`);
    return manualSections[ref];
  }
  if (ref.startsWith("faq:")) {
    const f = faqById[ref.slice(4)];
    if (!f) return err(where, `unknown faq ${ref}`);
    return `${f.question}\n${f.answer}`;
  }
  if (ref.startsWith("product:")) {
    const p = productById[ref.slice(8)];
    if (!p) return err(where, `unknown product ${ref}`);
    return productText(p);
  }
  if (ref.startsWith("order:")) {
    const m = ref.match(/^order:(BT\d{4}-\d{4})#([a-z]+)$/);
    if (!m || !orderById[m[1]] || !ORDER_SECTIONS.includes(m[2])) return err(where, `bad order ref ${ref}`);
    if (m[1] !== item.order_id) return err(where, `${ref} is not the question's order`);
    return orderSectionText(orderById[m[1]], m[2]);
  }
  if (ref.startsWith("chat:")) {
    const c = chatById[ref.slice(5)];
    if (!c) return err(where, `unknown chat ${ref}`);
    if (c._ground_truth.quality !== "good") return err(where, `${ref} is ${c._ground_truth.quality}, only good chats are approved`);
    if (c._ground_truth.leave_pending) return err(where, `${ref} stays pending, so it is never indexed`);
    return chatText(c);
  }
  return err(where, `unknown source_ref kind ${ref}`);
}

if (!Array.isArray(evalItems)) err("questions.json", "must be an array");
else {
  if (evalItems.length !== EVAL_TOTAL) err("questions.json", `expected ${EVAL_TOTAL} items, found ${evalItems.length}`);
  const ids = new Set();
  for (const [i, q] of evalItems.entries()) {
    const where = `eval[${i}] ${q?.id ?? ""}`;
    if (!/^q-\d{3}$/.test(q?.id ?? "")) err(where, "id must look like q-001");
    if (ids.has(q.id)) err(where, "duplicate id");
    ids.add(q.id);
    if (q.order_id !== null && !orderById[q.order_id]) err(where, `unknown order_id ${q.order_id}`);
    if (!isStr(q.question)) err(where, "question empty");
    else if (CS_SIDE_PHRASING.test(q.question)) err(where, "question must be in the shopper's voice (no shop-side phrasing)");
    if (!(q.category in EVAL_COUNTS)) err(where, `unknown category ${q.category}`);
    bump(evalStats, q.category);
    if (!["answer", "not_found"].includes(q.expect)) err(where, "expect must be answer or not_found");
    if ((q.category === "not_found") !== (q.expect === "not_found")) err(where, "only not_found items expect not_found");
    if (!Array.isArray(q.must_include) || !q.must_include.every((g) => Array.isArray(g) && g.length > 0 && g.every(isStr))) err(where, "must_include must be a list of non-empty string lists");
    if (!Array.isArray(q.must_not_include) || !q.must_not_include.every(isStr)) err(where, "must_not_include must be a list of strings");
    if (!Array.isArray(q.relevant_sources)) err(where, "relevant_sources must be a list");
    for (const s of q.must_not_include ?? []) if (norm(q.question).includes(norm(s))) err(where, `must_not_include "${s}" appears in the question itself`);
    if (q.category === "order_specific" && !q.order_id) err(where, "order_specific items set order_id");
    if (q.category === "cross_order_trap") {
      if (!q.order_id) err(where, "cross_order_trap items set order_id (order A)");
      const asked = [...q.question.matchAll(ORDER_NUMBER)].map((m) => m[0]);
      if (asked.length === 0 || asked.includes(q.order_id)) err(where, "cross_order_trap questions name another order number than order_id");
      if (q.must_not_include.length === 0) err(where, "cross_order_trap items need must_not_include (order B's values)");
    }
    if (q.category === "pii_in_question" && !PII_IN_TEXT.some((re) => re.test(q.question))) err(where, "pii_in_question item has no personal data in the question");

    if (q.expect === "not_found") {
      if (q.relevant_sources.length > 0) err(where, "not_found items must have no relevant_sources");
      if (q.must_include.length > 0) err(where, "not_found items must have no must_include");
      continue;
    }
    if (q.relevant_sources.length === 0) err(where, "answer items need relevant_sources");
    if (q.must_include.length === 0) err(where, "answer items need at least one must_include group");
    if (q.must_include.length > 2) warn(where, `${q.must_include.length} must_include groups (keep 1–2)`);
    const texts = Object.fromEntries(q.relevant_sources.map((ref) => [ref, norm(sourceText(ref, q, where) ?? "")]));
    for (const group of q.must_include) {
      if (!Object.values(texts).some((t) => group.some((alt) => t.includes(norm(alt))))) err(where, `must_include group [${group.join(" | ")}] is in no relevant source`);
    }
    for (const s of q.must_not_include) {
      const hit = Object.keys(texts).find((ref) => texts[ref].includes(norm(s)));
      if (hit) warn(where, `must_not_include "${s}" appears in relevant source ${hit}`);
    }
    if (q.category === "chat_knowledge" && !q.relevant_sources.some((r) => r.startsWith("chat:"))) err(where, "chat_knowledge items need a chat source");
    if (q.category === "order_specific" && !q.relevant_sources.some((r) => r.startsWith("order:"))) err(where, "order_specific items need an order source");
  }
  for (const [cat, n] of Object.entries(EVAL_COUNTS)) if ((evalStats[cat] ?? 0) !== n) err("questions.json", `category ${cat}: ${evalStats[cat] ?? 0} items (expected ${n})`);
}

// ---------- summary ----------

for (const w of warnings) console.warn(`WARN  ${w}`);
for (const e of errors) console.error(`ERROR ${e}`);
const fmt = (m) => Object.entries(m).map(([k, v]) => `${k} ${v}`).join(", ");
console.log("");
console.log(`orders  : ${orders.length} (${fmt(orderStats.status)})`);
console.log(`          channel ${fmt(orderStats.channel)}; payment ${fmt(orderStats.method)}; payment status ${fmt(orderStats.paymentStatus)}`);
console.log(`          edge cases ${[...orderStats.edge].sort().join(", ")}`);
console.log(`chats   : ${chats.length} (${fmt(stats.channel)}); quality ${fmt(stats.quality)}; pending ${stats.pending}`);
console.log(`pii     : ${stats.piiChats} chats with pii; ${PII_TYPES.map((t) => `${t} ${stats.pii[t] ?? 0}`).join(", ")}; ${stats.hard} marked hard`);
console.log(`eval    : ${evalItems.length} items (${fmt(evalStats)})`);
console.log(`result  : ${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length > 0 ? 1 : 0);
