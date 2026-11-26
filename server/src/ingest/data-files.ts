import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { OrderFileSchema, orderFromFile, type Order } from "../orders/order.types.js";
import { redact } from "../pii/redact.js";
import { CatalogFileSchema, catalogFromFile, type Catalog } from "../products/product.js";
import { loadManualDocuments } from "./manual-loader.js";
import type { SourceDocument } from "./source-document.js";

/** Paths inside DATA_DIR (docs/DATA_FORMAT.md › Layout). */
export function dataPaths(dataDir: string) {
  return {
    company: path.join(dataDir, "company.json"),
    manualDir: path.join(dataDir, "manual"),
    products: path.join(dataDir, "products.json"),
    orders: path.join(dataDir, "orders.json"),
    faq: path.join(dataDir, "faq.json"),
    suggestedQuestions: path.join(dataDir, "suggested-questions.json"),
    chats: path.join(dataDir, "chats", "chats.json"),
    evalQuestions: path.join(dataDir, "eval", "questions.json"),
  };
}

const EscalationSchema = z.object({ topic: z.string(), team: z.string(), contact: z.string() });
/** company.json: the shop. Other keys are allowed; only these are read (and the allowlist, below). */
const CompanySchema = z.object({
  name: z.string().min(1),
  support_hours: z.string().optional(),
  escalation: z.array(EscalationSchema).default([]),
});
export type Company = z.infer<typeof CompanySchema> & {
  /**
   * Text the redactor keeps because it is the shop's own, never a shopper's: its contacts (every email
   * and phone in company.json; every phone, email, bank account and address printed in its policies and
   * FAQ) and its names (company, shop and brand names).
   */
  allowlist: string[];
};

/** What the shop publishes besides company.json, for the allowlist. */
export interface ShopPublications {
  /** The shop's own documents: policies and FAQ. */
  texts?: string[];
  /** Brand or product-line names, e.g. the catalog's category lines. */
  brandNames?: string[];
}

const CONTACT_LIKE = /^(?:[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|\+?[\d\s().-]{9,})$/;

// "บริษัท … จำกัด", "ห้างหุ้นส่วนจำกัด …": the registered form around the name people actually use.
const COMPANY_FORM = /^(?:บริษัท|ห้างหุ้นส่วนจำกัด|หจก\.)\s*|\s*(?:จำกัด(?:\s*\(มหาชน\))?|Co\.,?\s*Ltd\.?)$/g;
// "ใบเตยช็อป — ของใช้ดี ๆ สำหรับบ้าน": a name, then a tagline.
const TAGLINE_SEPARATOR = /\s+[—–-]\s+/;
const NAME_KEYS = ["name", "legal_name", "product", "product_en"];
/** company.json keys that may list the shop's store or channel names (strings, or objects with `name`). */
const STORE_NAME_KEYS = ["channels", "stores", "store_names", "shop_names"];
/**
 * Shorter names could be a person's nickname too ("ใบเตย", "น้ำหวาน"), and the allowlist would then keep
 * a shopper's name. A shop name that short is simply not allowlisted.
 */
const MIN_SHOP_NAME_CHARS = 8;

/**
 * The shop's own names in company.json: its company name with and without the registered form, the
 * shop name before a tagline, its English name, and any store or channel names it lists.
 */
export function shopNamesIn(raw: unknown): string[] {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return [];
  const record = raw as Record<string, unknown>;
  const names = NAME_KEYS.flatMap((key) => {
    const value = record[key];
    if (typeof value !== "string") return [];
    const name = value.split(TAGLINE_SEPARATOR)[0]?.trim() ?? "";
    return [name, name.replace(COMPANY_FORM, "").trim()];
  });
  const stores = STORE_NAME_KEYS.flatMap((key) => {
    const value = record[key];
    if (!Array.isArray(value)) return [];
    return value.flatMap((entry: unknown) => {
      if (typeof entry === "string") return [entry];
      const name = entry !== null && typeof entry === "object" ? (entry as Record<string, unknown>).name : undefined;
      return typeof name === "string" ? [name] : [];
    });
  });
  return [...names, ...stores].map((name) => name.trim()).filter((name) => [...name].length >= MIN_SHOP_NAME_CHARS);
}

/** Collects contact-looking strings anywhere in a JSON value (new fields need no code change). */
export function contactsIn(value: unknown): string[] {
  if (typeof value === "string") return CONTACT_LIKE.test(value.trim()) ? [value.trim()] : [];
  if (Array.isArray(value)) return value.flatMap(contactsIn);
  if (value !== null && typeof value === "object") return Object.values(value).flatMap(contactsIn);
  return [];
}

// Every FAQ is shared knowledge; an order-specific answer comes from the order itself.
const FaqSchema = z.array(
  z
    .object({
      id: z.string().regex(/^[a-z0-9-]+$/),
      question: z.string().min(1),
      answer: z.string().min(1),
      tags: z.array(z.string()).default([]),
    })
    .strict(),
);

const SuggestedQuestionsSchema = z.record(z.string(), z.array(z.string()));
export type SuggestedQuestions = z.infer<typeof SuggestedQuestionsSchema>;

/** Reads and validates a JSON file; the error names the file. */
export async function readJsonFile<T>(filePath: string, schema: z.ZodType<T>): Promise<T> {
  const raw = JSON.parse(await readFile(filePath, "utf8")) as unknown;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new Error(`${filePath}: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

/**
 * Loads company.json with its allowlist. Every phone number, email, bank account and address printed
 * in the shop's own documents is the shop's own, never a shopper's personal data. The allowlist matches
 * exact text, so a shopper's own address, account or name ("ใบเตย" is not "ใบเตยช็อป") is still removed.
 */
export async function loadCompany(filePath: string, published: ShopPublications = {}): Promise<Company> {
  const raw = JSON.parse(await readFile(filePath, "utf8")) as unknown;
  const company = await readJsonFile(filePath, CompanySchema);
  const allowlist = [
    ...company.escalation.map((entry) => entry.contact),
    ...contactsIn(raw),
    ...publishedContacts(published.texts ?? []),
    ...shopNamesIn(raw),
    ...(published.brandNames ?? []),
  ];
  return { ...company, allowlist: [...new Set(allowlist)] };
}

const PUBLISHED_CONTACT_TYPES: ReadonlySet<string> = new Set(["phone", "email", "bank_account", "address"]);

/** Phone numbers, emails, bank accounts and addresses printed in the given texts. */
export function publishedContacts(texts: string[]): string[] {
  return texts.flatMap((text) =>
    redact(text)
      .spans.filter((span) => PUBLISHED_CONTACT_TYPES.has(span.type))
      .map((span) => span.value),
  );
}

export async function loadCatalog(filePath: string): Promise<Catalog> {
  const file = await readJsonFile(filePath, CatalogFileSchema);
  throwOnDuplicateIds(filePath, file.products.map((product) => product.id));
  return catalogFromFile(file);
}

/** The orders, with product names resolved from the catalog. */
export async function loadOrders(filePath: string, catalog: Catalog): Promise<Order[]> {
  const files = await readJsonFile(filePath, z.array(OrderFileSchema));
  throwOnDuplicateIds(filePath, files.map((file) => file.id));
  return files.map((file) => orderFromFile(file, catalog.productNames));
}

function throwOnDuplicateIds(filePath: string, ids: string[]): void {
  const duplicate = ids.find((id, index) => ids.indexOf(id) !== index);
  if (duplicate !== undefined) throw new Error(`${filePath}: duplicate id ${duplicate}`);
}

export async function loadFaqDocuments(filePath: string): Promise<SourceDocument[]> {
  const entries = await readJsonFile(filePath, FaqSchema);
  return entries.map((entry) => ({
    sourceRef: `faq:${entry.id}`,
    sourceType: "faq",
    orderId: null,
    title: `คำถามที่พบบ่อย › ${entry.question}`,
    content: `คำถาม: ${entry.question}\nคำตอบ: ${entry.answer}`,
  }));
}

export async function loadSuggestedQuestions(filePath: string): Promise<SuggestedQuestions> {
  return readJsonFile(filePath, SuggestedQuestionsSchema);
}

/** company.json with an allowlist from the policies, FAQ and catalog brand lines of the same data folder. */
export async function loadCompanyWithAllowlist(dataDir: string): Promise<Company> {
  const paths = dataPaths(dataDir);
  const documents = [...(await loadManualDocuments(paths.manualDir)), ...(await loadFaqDocuments(paths.faq))];
  const catalog = await loadCatalog(paths.products);
  return loadCompany(paths.company, {
    texts: documents.map((document) => `${document.title}\n${document.content}`),
    brandNames: brandNamesOf(catalog),
  });
}

/** The catalog's brand lines ("ใบเตยคิทเช่น"): the shop's own names. */
export function brandNamesOf(catalog: Catalog): string[] {
  return [...catalog.categories.values()].map((category) => category.line);
}
