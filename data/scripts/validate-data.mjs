#!/usr/bin/env node
// Validates the fictional online-shop knowledge base in data/ against docs/DATA_FORMAT.md.
// Dependency-free (Node 22). Usage: node data/scripts/validate-data.mjs
// Exits 1 on any error; word-count outliers are warnings only.
// Orders, chats and eval files are checked by validate-chats-eval.mjs, not here.

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname, basename, relative } from "node:path";
import { fileURLToPath } from "node:url";

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const MANUAL_DIR = join(DATA_DIR, "manual");

const SECTION_WORDS = { min: 120, max: 400 };
const FAQ_MIN = 200;
const SUGGESTED = { general: { min: 5, max: 10 }, order: { min: 3, max: 6 } };
const ORDER_ID = /^BT\d{4}-\d{4}$/;
const STOCK = ["in_stock", "low_stock", "out_of_stock", "preorder", "discontinued"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Real companies and brands that must never appear: the shop, carriers, banks and marketplace are fictional.
const FORBIDDEN_STRINGS = [
  // carriers and delivery
  "Kerry", "Flash Express", "J&T", "Ninja Van", "DHL", "FedEx", "ไปรษณีย์ไทย", "Thailand Post", "Grab", "LINE MAN",
  "Lineman", "Robinhood", "foodpanda", "Lalamove",
  // marketplaces and retail
  "Shopee", "Lazada", "TikTok", "Amazon", "7-Eleven", "เซเว่น", "Lotus's", "Big C", "Makro", "IKEA", "HomePro",
  "Watsons", "Boots", "Sephora",
  // banks and payments
  "กสิกร", "ไทยพาณิชย์", "ธนาคารกรุงเทพ", "กรุงไทย", "กรุงศรี", "ทหารไทย", "ธนชาต", "ออมสิน", "ธ.ก.ส.", "KBank", "SCB",
  "Krungsri", "ttb", "Visa", "Mastercard", "JCB", "PayPal", "TrueMoney", "LINE Pay", "Rabbit",
  // tech, appliances, beauty, pet, apparel
  "Apple", "iPhone", "iPad", "MacBook", "AirPods", "MagSafe", "Lightning", "Samsung", "Xiaomi", "Huawei", "OPPO", "vivo",
  "Android", "iOS", "Google", "Anker", "Baseus", "Ugreen", "Logitech", "Sony", "JBL", "Bose", "Dyson", "Philips", "Tefal",
  "Sharp", "Panasonic", "Electrolux", "Toshiba", "Hitachi", "Nivea", "Garnier", "L'Oreal", "Olay", "Cetaphil",
  "La Roche", "Royal Canin", "Whiskas", "Pedigree", "Uniqlo", "Zara", "Nike", "Adidas", "H&M", "TSA",
];

// Resolutions that live only in past chats (agreed with data-chats-eval). Strings match anywhere;
// regexes are used where a plain substring would hit unrelated words (WELCOME100 contains "E1").
const CHAT_ONLY_MARKERS = [
  "หลักสตางค์", "เศษสตางค์", "ยอดไม่ตรง", /(?<![A-Za-z0-9])E1(?![0-9])/, "ดันตะกร้า", "ใบพัดปั๊ม", "แช่น้ำส้มสายชู",
  "45W", "45 วัตต์", "หดตัว", "เผื่อไซซ์", "แตะค้าง", "17:00", "ตัดการทำงาน", "ฝาหลัง",
];

// Shared knowledge is customer-facing: no internal channels, priority codes or CS-side instructions.
const INTERNAL_MARKERS = [
  /Slack/i, /#cs-/i, /(?<![A-Za-z0-9])P[123](?![A-Za-z0-9])/, /ทีม CS/, /ลูกค้าถามว่า/, /ให้แจ้งว่า/, /แจ้งลูกค้าว่า/,
  /ส่งต่อทีม/, /ส่งต่อเรื่อง/, /ก่อนตอบ/, /กลุ่ม LINE ภายใน/,
];

const errors = [];
const warnings = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);
const rel = (p) => relative(DATA_DIR, p);

const segmenter = new Intl.Segmenter("th", { granularity: "word" });
function countWords(text) {
  let n = 0;
  for (const s of segmenter.segment(text)) if (s.isWordLike) n++;
  return n;
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    err(rel(path), `cannot read JSON (${e.message})`);
    return undefined;
  }
}

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isStr = (v) => typeof v === "string" && v.trim().length > 0;
const isNum = (v) => typeof v === "number" && Number.isFinite(v) && v > 0;
const isStrArr = (v) => Array.isArray(v) && v.every(isStr);
const strOrNull = (v) => v === null || isStr(v);
const dateOrNull = (v) => v === null || (typeof v === "string" && DATE.test(v));

// ---------- manual ----------

const manualStats = { files: 0, sections: 0, words: 0 };
const manualTexts = [];

function validateManualFile(path) {
  const fileId = basename(path, ".md");
  const where = rel(path);
  const raw = readFileSync(path, "utf8");
  manualTexts.push(raw);

  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(fileId)) err(where, "file id must be kebab-case");
  const fm = raw.match(/^---\n([\s\S]*?)\n---\n/);
  if (!fm) return err(where, "missing front matter");
  const meta = Object.fromEntries(
    fm[1].split("\n").map((l) => l.match(/^(\w+):\s*(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()]),
  );
  if (meta.id !== fileId) err(where, `front matter id "${meta.id}" must equal file id "${fileId}"`);
  if (!isStr(meta.title)) err(where, "front matter title is empty");

  const lines = raw.slice(fm[0].length).split("\n");
  const h1 = lines.filter((l) => /^# /.test(l));
  if (h1.length !== 1) err(where, `expected exactly one "# " title, found ${h1.length}`);
  else if (meta.title && h1[0].slice(2).trim() !== meta.title) warn(where, "# title differs from front matter title");

  const anchors = new Set();
  const sections = [];
  let current = null;
  for (const line of lines) {
    if (/^## /.test(line)) {
      const m = line.match(/^## (.+?)\s*\{#([a-z0-9]+(?:-[a-z0-9]+)*)\}\s*$/);
      if (!m) {
        err(where, `"##" heading without a kebab-case {#anchor}: ${line}`);
        current = null;
        continue;
      }
      if (anchors.has(m[2])) err(where, `duplicate anchor #${m[2]}`);
      anchors.add(m[2]);
      current = { anchor: m[2], text: "" };
      sections.push(current);
    } else if (current) current.text += line + "\n";
  }
  if (sections.length === 0) err(where, "no ## sections");
  for (const s of sections) {
    const words = countWords(s.text);
    manualStats.words += words;
    if (words < SECTION_WORDS.min || words > SECTION_WORDS.max) {
      warn(`${where}#${s.anchor}`, `${words} words (expected ${SECTION_WORDS.min}–${SECTION_WORDS.max})`);
    }
  }
  manualStats.files++;
  manualStats.sections += sections.length;
}

if (!existsSync(MANUAL_DIR)) err("manual", "directory missing");
else for (const f of readdirSync(MANUAL_DIR).filter((f) => f.endsWith(".md")).sort()) validateManualFile(join(MANUAL_DIR, f));

// ---------- company.json ----------

const company = readJson(join(DATA_DIR, "company.json"));
if (company) {
  const where = "company.json";
  for (const k of ["name", "product", "support_hours"]) if (!isStr(company[k])) err(where, `${k} must be a non-empty string`);
  if (!Array.isArray(company.escalation) || company.escalation.length === 0) err(where, "escalation must be a non-empty array");
  else company.escalation.forEach((e, i) => {
    for (const k of ["topic", "team", "contact"]) if (!isStr(e?.[k])) err(where, `escalation[${i}].${k} must be a non-empty string`);
  });
}

// ---------- products.json ----------

const productStats = { total: 0, byCategory: {} };
const productIds = new Set();
const productsFile = readJson(join(DATA_DIR, "products.json"));
if (productsFile) {
  const where = "products.json";
  if (!isObj(productsFile)) err(where, "must be an object { as_of, currency, categories, products }");
  else {
    if (!DATE.test(productsFile.as_of ?? "")) err(where, "as_of must be YYYY-MM-DD");
    if (productsFile.currency !== "THB") err(where, "currency must be THB");
    const categories = new Set();
    for (const c of productsFile.categories ?? []) {
      if (!isStr(c?.id) || !isStr(c?.name) || !isStr(c?.line)) err(where, `category ${JSON.stringify(c)} needs id, name, line`);
      categories.add(c?.id);
    }
    const products = Array.isArray(productsFile.products) ? productsFile.products : [];
    if (products.length === 0) err(where, "products must be a non-empty array");
    const skus = new Set();
    const asOf = productsFile.as_of;
    for (const p of products) productIds.add(p?.id);

    const checkStock = (w, stock, restock, allowed = STOCK) => {
      if (!allowed.includes(stock)) err(w, `stock must be one of ${allowed.join("/")}`);
      if (!dateOrNull(restock)) err(w, "restock_date must be YYYY-MM-DD or null");
      if (stock === "preorder" && !restock) err(w, "preorder needs restock_date (expected ship date)");
      if (!["preorder", "out_of_stock"].includes(stock) && restock) err(w, `restock_date must be null when stock is ${stock}`);
      if (restock && asOf && restock < asOf) err(w, `restock_date ${restock} is before as_of ${asOf}`);
    };

    products.forEach((p, i) => {
      const w = `${where}[${p?.id ?? i}]`;
      productStats.total++;
      productStats.byCategory[p?.category] = (productStats.byCategory[p?.category] ?? 0) + 1;
      if (!/^p-\d{3}$/.test(p?.id ?? "")) err(w, "id must look like p-001");
      if (!isStr(p?.sku) || skus.has(p.sku)) err(w, `sku missing or duplicate: ${p?.sku}`);
      skus.add(p?.sku);
      if (!isStr(p?.name)) err(w, "name is empty");
      if (!categories.has(p?.category)) err(w, `unknown category ${p?.category}`);
      if (!isStr(p?.description)) err(w, "description is empty");
      if (!isObj(p?.specs)) err(w, "specs must be an object");
      else for (const [k, v] of Object.entries(p.specs)) if (!isStr(k) || !isStr(v)) err(w, `spec ${k} must be a non-empty string`);
      for (const k of ["usage", "care", "allergens", "sale_label"]) if (!strOrNull(p?.[k])) err(w, `${k} must be a string or null`);
      for (const k of ["returnable", "final_sale", "bulky"]) if (typeof p?.[k] !== "boolean") err(w, `${k} must be boolean`);
      if (!isStr(p?.return_note)) err(w, "return_note is empty");
      if (p?.final_sale && p?.returnable) err(w, "a final_sale product cannot be returnable");
      if (!isStrArr(p?.tags)) err(w, "tags must be a string array");
      if (p?.warranty !== null && !(Number.isInteger(p?.warranty?.months) && p.warranty.months > 0 && isStr(p.warranty.details))) {
        err(w, "warranty must be null or { months, details }");
      }
      if (p?.shelf_life !== null && !["unopened", "after_opening", "storage"].every((k) => isStr(p?.shelf_life?.[k]))) {
        err(w, "shelf_life must be null or { unopened, after_opening, storage }");
      }
      if (["food", "beauty"].includes(p?.category) && !p?.shelf_life && !p?.tags?.includes("วัสดุสิ้นเปลือง")) {
        if (!["p-044", "p-045", "p-062"].includes(p?.id)) warn(w, "food/beauty product without shelf_life");
      }
      // Prices: product price, or every variant priced.
      const variants = Array.isArray(p?.variants) ? p.variants : null;
      if (!variants) err(w, "variants must be an array");
      if (p?.price === null) {
        if (!variants?.length || !variants.every((v) => isNum(v?.price))) err(w, "price is null, so every variant needs a price");
      } else if (!isNum(p?.price)) err(w, "price must be a positive number or null");
      // Sale.
      const hasSale = p?.sale_price !== null || variants?.some((v) => v?.sale_price !== null && v?.sale_price !== undefined);
      if (hasSale) {
        if (!DATE.test(p?.sale_start ?? "") || !DATE.test(p?.sale_end ?? "") || p.sale_start > p.sale_end) err(w, "sale needs sale_start <= sale_end");
        if (!isStr(p?.sale_label)) err(w, "sale needs sale_label");
        if (p?.sale_price !== null && !(isNum(p.sale_price) && p.sale_price < p.price)) err(w, "sale_price must be below price");
      } else if (p?.sale_start || p?.sale_end) err(w, "sale dates without a sale price");
      checkStock(w, p?.stock, p?.restock_date);
      for (const v of variants ?? []) {
        const vw = `${w}/${v?.sku}`;
        if (!isStr(v?.sku) || skus.has(v.sku)) err(vw, "variant sku missing or duplicate");
        skus.add(v?.sku);
        if (!isStr(v?.name)) err(vw, "variant name is empty");
        if (v?.price !== null && !isNum(v?.price)) err(vw, "variant price must be a number or null");
        const base = v?.price ?? p?.price;
        if (v?.sale_price !== null && !(isNum(v?.sale_price) && v.sale_price < base)) err(vw, "variant sale_price must be below its price");
        checkStock(vw, v?.stock, v?.restock_date, STOCK.filter((s) => s !== "discontinued"));
      }
      // Bundles.
      if (p?.bundle_items !== null) {
        if (!isStrArr(p?.bundle_items) || p.bundle_items.length < 2) err(w, "bundle_items must list at least 2 product ids");
        if (!p?.tags?.includes("bundle")) err(w, "bundle products need the tag 'bundle'");
      }
    });
    for (const p of products) {
      for (const id of p?.bundle_items ?? []) {
        if (!productIds.has(id)) err(`${where}[${p.id}]`, `bundle item ${id} does not exist`);
        if (products.find((q) => q.id === id)?.bundle_items) err(`${where}[${p.id}]`, `bundle item ${id} is itself a bundle`);
      }
    }
  }
}

// ---------- knowledge corpus for traceability ----------

const productText = productsFile ? JSON.stringify(productsFile) : "";
const corpus = [...manualTexts, productText].join("\n");
const corpusNorm = normalize(corpus);
const corpusNumbers = new Set([...normalize(corpus).matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0]));

function normalize(text) {
  // Drop thousands separators and collapse whitespace, so "1,590" in an answer matches 1590 in products.json.
  return text.replace(/(\d),(?=\d{3})/g, "$1").replace(/\\"/g, '"').replace(/\s+/g, " ");
}

// ---------- faq.json ----------

const faqStats = { total: 0, byStage: {} };
const faq = readJson(join(DATA_DIR, "faq.json"));
if (faq) {
  if (!Array.isArray(faq)) err("faq.json", "must be an array");
  else {
    const seen = new Set();
    const questions = new Set();
    faq.forEach((f, i) => {
      const where = `faq.json[${f?.id ?? i}]`;
      faqStats.total++;
      const stage = f?.tags?.[0] ?? "(none)";
      faqStats.byStage[stage] = (faqStats.byStage[stage] ?? 0) + 1;
      const keys = Object.keys(f ?? {}).sort().join(",");
      if (keys !== "answer,id,question,tags") err(where, `keys must be id, question, answer, tags (got ${keys})`);
      if (!/^faq-\d{3}$/.test(f?.id ?? "")) err(where, `id "${f?.id}" must look like faq-001`);
      else if (i > 0 && f.id <= faq[i - 1]?.id) err(where, `id ${f.id} is not in ascending order`);
      if (seen.has(f?.id)) err(where, `duplicate id ${f.id}`);
      seen.add(f?.id);
      if (!isStr(f?.question)) err(where, "question is empty");
      else if (questions.has(f.question)) err(where, "duplicate question");
      questions.add(f?.question);
      if (!isStr(f?.answer)) err(where, "answer is empty");
      if (!isStrArr(f?.tags) || f.tags.length === 0) err(where, "tags must be a non-empty string array");
      if (isStr(f?.answer)) checkTraceable(where, f.answer);
    });
    if (faq.length < FAQ_MIN) warn("faq.json", `${faq.length} entries (expected at least ${FAQ_MIN})`);
  }
}

// Every fact in an FAQ answer must exist in the manual or products.json. Checked mechanically:
// numbers, codes, product ids, quoted UI labels, menu-path segments and .example hosts.
function checkTraceable(where, answer) {
  // Answers are neutral source text: the answer model adds the polite reply voice.
  if (/(ค่ะ|ครับ|คะ|นะคะ)(?![ก-๙])/.test(answer)) err(where, "answer must be neutral (no ค่ะ/คะ/ครับ)");
  const norm = normalize(answer);
  for (const m of norm.matchAll(/\d+(?:\.\d+)?/g)) {
    if (!corpusNumbers.has(m[0])) err(where, `number ${m[0]} is not in the manual or products`);
  }
  for (const m of answer.matchAll(/\bp-\d{3}\b/g)) if (!productIds.has(m[0])) err(where, `unknown product ${m[0]}`);
  for (const m of answer.matchAll(/(?<![A-Za-z0-9])[A-Z][A-Z0-9]{2,}(?![A-Za-z0-9])/g)) {
    if (!corpus.includes(m[0])) err(where, `code ${m[0]} is not in the manual or products`);
  }
  for (const m of answer.matchAll(/"([^"]+)"/g)) {
    if (!corpusNorm.includes(normalize(m[1]))) err(where, `quoted label "${m[1]}" is not in the manual or products`);
  }
  // Menu paths: each "A › B" step (the space-delimited words around the arrow) must exist as written.
  for (const m of answer.matchAll(/(\S+) › "?([^\s"]+)/g)) {
    const step = `${m[1].replace(/"/g, "")} › `;
    const next = m[2];
    if (!corpusNorm.includes(step) || !corpusNorm.includes(next)) err(where, `menu step "${m[1]} › ${next}" is not in the manual`);
  }
  for (const m of answer.matchAll(/[a-z0-9.-]+\.example(?:\/[a-z-]+)?/g)) {
    if (!corpus.includes(m[0])) err(where, `address ${m[0]} is not in the manual`);
  }
}

// ---------- suggested-questions.json ----------

const sq = readJson(join(DATA_DIR, "suggested-questions.json"));
if (sq) {
  const where = "suggested-questions.json";
  if (!Array.isArray(sq.general)) err(where, "general list is required");
  for (const [k, list] of Object.entries(sq)) {
    const isGeneral = k === "general";
    if (!isGeneral && !ORDER_ID.test(k)) err(where, `key ${k} must be "general" or an order id like BT2610-0142`);
    const { min, max } = isGeneral ? SUGGESTED.general : SUGGESTED.order;
    if (!isStrArr(list) || list.length < min || list.length > max) err(where, `${k} must have ${min}–${max} questions`);
  }
}

// ---------- not-covered markers ----------

const NOT_COVERED_PATH = join(DATA_DIR, "NOT_COVERED.md");
const notCoveredMarkers = [];
if (!existsSync(NOT_COVERED_PATH)) err("NOT_COVERED.md", "missing");
else {
  for (const line of readFileSync(NOT_COVERED_PATH, "utf8").split("\n")) {
    if (line.startsWith("markers:")) for (const m of line.matchAll(/`([^`]+)`/g)) notCoveredMarkers.push(m[1]);
  }
  if (notCoveredMarkers.length === 0) err("NOT_COVERED.md", "no markers: lines found");
}

// ---------- string checks across knowledge files ----------

const EMAIL_RE = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+\.)+[A-Za-z]{2,}/g;
const URL_RE = /https?:\/\/([A-Za-z0-9.-]+)/g;
const PHONE_RE = /(?<!\d)0\d{1,2}-\d{3}-\d{3,4}(?!\d)/g;
const KNOWLEDGE_FILES = [
  ...(existsSync(MANUAL_DIR) ? readdirSync(MANUAL_DIR).filter((f) => f.endsWith(".md")).map((f) => join(MANUAL_DIR, f)) : []),
  join(DATA_DIR, "products.json"), join(DATA_DIR, "faq.json"), join(DATA_DIR, "suggested-questions.json"), join(DATA_DIR, "company.json"),
].filter((p) => existsSync(p));

const matches = (text, marker) =>
  marker instanceof RegExp ? marker.test(text) : text.toLowerCase().includes(marker.toLowerCase());

for (const path of KNOWLEDGE_FILES) {
  const where = rel(path);
  const text = readFileSync(path, "utf8");
  for (const s of FORBIDDEN_STRINGS) {
    const re = /^[A-Za-z' ]+$/.test(s) ? new RegExp(`(?<![A-Za-z])${s}(?![A-Za-z])`) : null;
    if (re ? re.test(text) : text.includes(s)) err(where, `real-world name "${s}"`);
  }
  for (const m of text.matchAll(EMAIL_RE)) if (!m[0].toLowerCase().endsWith(".example")) err(where, `email outside .example: ${m[0]}`);
  for (const m of text.matchAll(URL_RE)) if (!m[1].toLowerCase().endsWith(".example")) err(where, `URL host outside .example: ${m[1]}`);
  for (const m of text.matchAll(PHONE_RE)) if (!/^0\d{1,2}-000-\d{4}$/.test(m[0])) err(where, `phone number must look like 02-000-xxxx: ${m[0]}`);
  if (where === "company.json") continue; // internal routing lives here on purpose
  for (const re of INTERNAL_MARKERS) {
    const m = text.match(re);
    if (m) err(where, `internal-only wording: "${m[0]}"`);
  }
  // Shared knowledge holds no case-specific numbers: a quoted order number could leak into another order's reply.
  for (const m of text.matchAll(/BT\d{4}-\d{4}|MPR[A-Z0-9]{8}/g)) err(where, `case-specific order number ${m[0]}`);
  for (const marker of CHAT_ONLY_MARKERS) if (matches(text, marker)) err(where, `chat-only resolution leaked: ${marker}`);
  for (const marker of notCoveredMarkers) if (matches(text, marker)) err(where, `not-covered topic present: "${marker}"`);
}

// ---------- report ----------

for (const w of warnings) console.warn(`WARN  ${w}`);
for (const e of errors) console.error(`ERROR ${e}`);
console.log("");
console.log(`manual    : ${manualStats.files} files, ${manualStats.sections} sections, ${manualStats.words} words`);
console.log(`products  : ${productStats.total} (${Object.entries(productStats.byCategory).map(([k, n]) => `${k} ${n}`).join(", ")})`);
console.log(`faq       : ${faqStats.total} entries (${Object.entries(faqStats.byStage).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", ")})`);
console.log(`suggested : ${sq ? Object.values(sq).reduce((n, a) => n + (Array.isArray(a) ? a.length : 0), 0) : 0} questions`);
console.log(`not-cover : ${notCoveredMarkers.length} markers`);
console.log(`result    : ${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length > 0 ? 1 : 0);
