import { z } from "zod";
import type { SourceDocument } from "../ingest/source-document.js";
import { baht, thaiDate } from "../orders/thai-format.js";

const STOCK_STATES = ["in_stock", "low_stock", "out_of_stock", "preorder", "discontinued"] as const;
type StockState = (typeof STOCK_STATES)[number];

// The labels data-core's policies and FAQ use (docs/DATA_FORMAT.md › products).
const STOCK_LABELS: Record<StockState, string> = {
  in_stock: "มีสินค้า",
  low_stock: "ใกล้หมด",
  out_of_stock: "สินค้าหมด",
  preorder: "พรีออเดอร์",
  discontinued: "เลิกจำหน่าย",
};

const VariantSchema = z
  .object({
    sku: z.string().min(1),
    name: z.string().min(1),
    /** null: the product's price (and sale price) apply. */
    price: z.number().nonnegative().nullable(),
    sale_price: z.number().nonnegative().nullable(),
    stock: z.enum(STOCK_STATES),
    restock_date: z.iso.date().nullable(),
  })
  .strict();

/** One product of data/products.json (docs/DATA_FORMAT.md › products). Unknown keys are rejected. */
const ProductFileSchema = z
  .object({
    id: z.string().regex(/^p-\d{3}$/),
    sku: z.string().min(1),
    name: z.string().min(1),
    category: z.string().min(1),
    /** null when every variant carries its own price. */
    price: z.number().nonnegative().nullable(),
    sale_price: z.number().nonnegative().nullable(),
    sale_start: z.iso.date().nullable(),
    sale_end: z.iso.date().nullable(),
    sale_label: z.string().min(1).nullable(),
    variants: z.array(VariantSchema),
    stock: z.enum(STOCK_STATES),
    /** out_of_stock: the expected restock date; preorder: the expected ship date. */
    restock_date: z.iso.date().nullable(),
    description: z.string().min(1),
    specs: z.record(z.string(), z.string()),
    usage: z.string().nullable(),
    care: z.string().nullable(),
    warranty: z.object({ months: z.number().int().positive(), details: z.string().min(1) }).strict().nullable(),
    shelf_life: z
      .object({ unopened: z.string().min(1), after_opening: z.string().min(1), storage: z.string().min(1) })
      .strict()
      .nullable(),
    allergens: z.string().nullable(),
    returnable: z.boolean(),
    return_note: z.string().min(1),
    final_sale: z.boolean(),
    bulky: z.boolean(),
    /** Product ids in a bundle, or null for a single product. */
    bundle_items: z.array(z.string().regex(/^p-\d{3}$/)).nullable(),
    /** Search words for the shop's own site; not rendered. */
    tags: z.array(z.string()),
  })
  .strict();

export const CatalogFileSchema = z
  .object({
    as_of: z.iso.date(),
    currency: z.literal("THB"),
    categories: z.array(z.object({ id: z.string().min(1), name: z.string().min(1), line: z.string().min(1) }).strict()).min(1),
    products: z.array(ProductFileSchema),
  })
  .strict();

export type CatalogFile = z.infer<typeof CatalogFileSchema>;
export type Product = z.infer<typeof ProductFileSchema>;

/** The products with what rendering needs to resolve: category names and product names by id. */
export interface Catalog {
  products: Product[];
  categories: ReadonlyMap<string, CatalogFile["categories"][number]>;
  productNames: ReadonlyMap<string, string>;
}

/** Validates the references inside the catalog (categories, bundle items) and indexes it. */
export function catalogFromFile(file: CatalogFile): Catalog {
  const categories = new Map(file.categories.map((category) => [category.id, category]));
  const productNames = new Map(file.products.map((product) => [product.id, product.name]));
  for (const product of file.products) {
    if (!categories.has(product.category)) throw new Error(`product ${product.id}: unknown category ${product.category}`);
    const unknownItem = product.bundle_items?.find((itemId) => !productNames.has(itemId));
    if (unknownItem !== undefined) throw new Error(`product ${product.id}: unknown bundle item ${unknownItem}`);
    const unpriced = product.price === null && (product.variants.length === 0 || product.variants.some((variant) => variant.price === null));
    if (unpriced) throw new Error(`product ${product.id}: no price`);
  }
  return { products: file.products, categories, productNames };
}

export function productSourceRef(productId: string): string {
  return `product:${productId}`;
}

/** A product as Thai text, indexed as a shared, searchable document. */
export function productSourceDocument(product: Product, catalog: Catalog): SourceDocument {
  const category = catalog.categories.get(product.category);
  if (!category) throw new Error(`product ${product.id}: unknown category ${product.category}`);
  return {
    sourceRef: productSourceRef(product.id),
    sourceType: "product",
    orderId: null,
    title: `สินค้า › ${category.name} › ${product.name}`,
    content: [
      `ชื่อสินค้า: ${product.name} (รหัสสินค้า ${product.sku})`,
      `หมวดหมู่: ${category.name} (${category.line})`,
      ...priceLines(product),
      ...saleLines(product),
      `สต็อก: ${stockText(product.stock, product.restock_date)}`,
      ...(product.bundle_items === null
        ? []
        : [`สินค้าในชุด: ${product.bundle_items.map((itemId) => catalog.productNames.get(itemId) ?? itemId).join(", ")}`]),
      `รายละเอียด: ${product.description}`,
      ...Object.entries(product.specs).map(([label, value]) => `${label}: ${value}`),
      ...(product.usage === null ? [] : [`วิธีใช้: ${product.usage}`]),
      ...(product.care === null ? [] : [`การดูแลรักษา: ${product.care}`]),
      ...(product.warranty === null ? [] : [`การรับประกัน: ${product.warranty.months} เดือน ${product.warranty.details}`]),
      ...shelfLifeLines(product.shelf_life),
      ...(product.allergens === null ? [] : [`สารก่อภูมิแพ้: ${product.allergens}`]),
      ...(product.bulky ? ["สินค้าชิ้นใหญ่: ใช่"] : []),
      ...(product.final_sale ? ["Final Sale: ใช่"] : []),
      `เงื่อนไขการคืน: ${product.return_note}`,
    ].join("\n"),
  };
}

function priceLines(product: Product): string[] {
  if (product.variants.length === 0) {
    return product.price === null ? [] : [`ราคา: ${priceText(product.price, product.sale_price)}`];
  }
  return [
    "ตัวเลือกและราคา:",
    ...product.variants.map((variant) => {
      // A variant without its own price sells at the product's price, sale included.
      const price = variant.price ?? product.price ?? 0;
      const salePrice = variant.price === null ? (variant.sale_price ?? product.sale_price) : variant.sale_price;
      return `- ${variant.name}: ${priceText(price, salePrice)} (${stockText(variant.stock, variant.restock_date)})`;
    }),
  ];
}

function priceText(price: number, salePrice: number | null): string {
  return salePrice === null ? baht(price) : `ปกติ ${baht(price)} ลดเหลือ ${baht(salePrice)}`;
}

/** The promotion a sale price belongs to, when the product or a variant has one. */
function saleLines(product: Product): string[] {
  const onSale = product.sale_price !== null || product.variants.some((variant) => variant.sale_price !== null);
  if (!onSale || product.sale_label === null) return [];
  const period =
    product.sale_start !== null && product.sale_end !== null
      ? ` ตั้งแต่ ${thaiDate(product.sale_start)} ถึง ${thaiDate(product.sale_end)}`
      : "";
  return [`โปรโมชัน: ${product.sale_label}${period}`];
}

function stockText(stock: StockState, restockDate: string | null): string {
  if (restockDate === null) return STOCK_LABELS[stock];
  const expected = stock === "preorder" ? "คาดว่าจะจัดส่งได้" : "คาดว่าสินค้าจะเข้า";
  return `${STOCK_LABELS[stock]} ${expected} ${thaiDate(restockDate)}`;
}

function shelfLifeLines(shelfLife: Product["shelf_life"]): string[] {
  if (shelfLife === null) return [];
  return [`อายุสินค้าและการเก็บรักษา: ${shelfLife.unopened} ${shelfLife.after_opening} ${shelfLife.storage}`];
}
