import { describe, expect, it } from "vitest";
import { OrderFileSchema, orderFromFile, orderTotals, type OrderFile } from "../../src/orders/order.types.js";
import { ORDER_SECTION_IDS, orderSourceDocuments, renderOrderSections, toOrderSummary } from "../../src/orders/render-order.js";
import { CatalogFileSchema, catalogFromFile, productSourceDocument } from "../../src/products/product.js";
import orderFiles from "../fixtures/data/orders.json" with { type: "json" };
import productFiles from "../fixtures/data/products.json" with { type: "json" };

const catalog = catalogFromFile(CatalogFileSchema.parse(productFiles));
const productNames = catalog.productNames;
const files = orderFiles.map((file) => OrderFileSchema.parse(file));
const [shippedFile, unpaidFile, deliveredFile] = files as [OrderFile, OrderFile, OrderFile];
const shipped = orderFromFile(shippedFile, productNames);
const unpaid = orderFromFile(unpaidFile, productNames);
const delivered = orderFromFile(deliveredFile, productNames);

function sectionContent(order: typeof shipped, sectionId: string): string {
  return renderOrderSections(order).find((section) => section.section_id === sectionId)?.content ?? "";
}

describe("renderOrderSections", () => {
  it("renders the six fixed sections in order with stable refs and titles", () => {
    const sections = renderOrderSections(shipped);
    expect(sections.map((section) => section.section_id)).toEqual([...ORDER_SECTION_IDS]);
    expect(sections.map((section) => section.source_ref)).toEqual(ORDER_SECTION_IDS.map((id) => `order:BT2610-0001#${id}`));
    expect(sections[3]?.title).toBe("คำสั่งซื้อ BT2610-0001 › การจัดส่ง");
  });

  it("renders the summary with the status label and the computed total, in Bangkok time and the Thai calendar", () => {
    expect(sectionContent(shipped, "summary")).toBe(
      [
        "เลขคำสั่งซื้อ: BT2610-0001",
        "สั่งซื้อผ่าน: เว็บไซต์ของร้าน",
        "วันที่สั่งซื้อ: 20 ต.ค. 2569 เวลา 14:32 น.",
        "สถานะคำสั่งซื้อ: จัดส่งแล้ว",
        "จำนวนสินค้า: 3 ชิ้น",
        "ยอดรวมทั้งสิ้น: 790 บาท",
      ].join("\n"),
    );
  });

  it("renders items with product names from products.json, discounts, the shipping fee and the total", () => {
    expect(sectionContent(shipped, "items")).toBe(
      [
        "- กระติกน้ำสแตนเลส 750 มล. (สีครีม) จำนวน 1 ชิ้น ราคาชิ้นละ 390 บาท รวม 390 บาท",
        "- แก้วเซรามิกพร้อมฝา 350 มล. (สีขาว) จำนวน 2 ชิ้น ราคาชิ้นละ 250 บาท รวม 500 บาท",
        "ราคาสินค้ารวม: 890 บาท",
        "ส่วนลด คูปอง NEWBIE100: ลด 100 บาท",
        "ค่าจัดส่ง: ส่งฟรี (0 บาท)",
        "ยอดรวมทั้งสิ้น: 790 บาท",
      ].join("\n"),
    );
  });

  it("adds the remote-area surcharge and the payment fee to the total", () => {
    expect(sectionContent(unpaid, "items")).toBe(
      [
        "- แก้วเซรามิกพร้อมฝา 350 มล. (สีขาว) จำนวน 1 ชิ้น ราคาชิ้นละ 250 บาท รวม 250 บาท",
        "ราคาสินค้ารวม: 250 บาท",
        "ค่าจัดส่ง: 40 บาท",
        "ค่าส่งพื้นที่ห่างไกล: 50 บาท",
        "ยอดรวมทั้งสิ้น: 340 บาท",
      ].join("\n"),
    );
    expect(sectionContent(delivered, "items")).toContain("ค่าธรรมเนียมเก็บเงินปลายทาง: 30 บาท\nยอดรวมทั้งสิ้น: 620 บาท");
  });

  it("renders payment with the deadline of an unpaid order and the time of a paid one", () => {
    expect(sectionContent(unpaid, "payment")).toBe(
      ["วิธีชำระเงิน: โอนเงินเข้าบัญชีร้าน", "สถานะการชำระเงิน: ยังไม่ได้ชำระ", "ต้องชำระภายใน: 22 ต.ค. 2569 เวลา 23:59 น."].join("\n"),
    );
    expect(sectionContent(delivered, "payment")).toBe(
      [
        "วิธีชำระเงิน: เก็บเงินปลายทาง",
        "สถานะการชำระเงิน: คืนเงินบางส่วนแล้ว",
        "ชำระเงินเมื่อ: 21 ต.ค. 2569 เวลา 15:20 น.",
        "ยอดคืนเงิน: 90 บาท",
        "คืนเงินเมื่อ: 24 ต.ค. 2569 เวลา 11:00 น.",
        "เหตุผลการคืนเงิน: ผ้าห่มมีตำหนิเล็กน้อย ลูกค้าเลือกรับส่วนลดแทนการคืนสินค้า",
      ].join("\n"),
    );
    const pending = { ...delivered, payment: { ...delivered.payment, refund: { amount: 90, at: null, reason: "ตำหนิ" } } };
    expect(sectionContent(pending, "payment")).toContain("สถานะการคืนเงิน: กำลังดำเนินการคืนเงิน");
  });

  it("renders shipping with the tracking number, or says there is none yet", () => {
    expect(sectionContent(shipped, "shipping")).toBe(
      [
        "ขนส่ง: ส่งไวเอ็กซ์เพรส (ขนส่งสมมติ) (ส่งธรรมดา)",
        "จังหวัดปลายทาง: เชียงใหม่",
        "ค่าจัดส่ง: ส่งฟรี (0 บาท)",
        "เลขพัสดุ: SW123456789TH",
        "ส่งพัสดุเมื่อ: 21 ต.ค. 2569 เวลา 10:05 น.",
        "กำหนดถึงโดยประมาณ: 23 ต.ค. 2569",
      ].join("\n"),
    );
    expect(sectionContent(unpaid, "shipping")).toContain("ค่าส่งพื้นที่ห่างไกล: 50 บาท\nเลขพัสดุ: ยังไม่มี (ยังไม่ได้ส่งพัสดุ)");
  });

  it("renders the timeline oldest first and the notes, or says there are none", () => {
    expect(sectionContent(shipped, "timeline").split("\n")[0]).toBe("- 20 ต.ค. 2569 เวลา 14:32 น.: สร้างคำสั่งซื้อ");
    expect(sectionContent(delivered, "notes")).toBe("- คำสั่งซื้อนี้ได้รับของแถมเป็นถุงผ้าลายช้าง 1 ใบ");
    expect(sectionContent(shipped, "notes")).toBe("ไม่มีหมายเหตุ");
  });

  it("indexes every section as an order document of that order", () => {
    const documents = orderSourceDocuments(unpaid);
    expect(documents).toHaveLength(ORDER_SECTION_IDS.length);
    expect(documents.every((document) => document.sourceType === "order" && document.orderId === "BT2610-0002")).toBe(true);
  });
});

describe("orders", () => {
  it("computes totals: items − discounts + shipping + surcharge + payment fee, the discount capped at the items' price", () => {
    expect(orderTotals(shipped)).toEqual({ itemCount: 3, subtotal: 890, discount: 100, shippingFee: 0, surcharge: 0, paymentFee: 0, total: 790 });
    expect(orderTotals(unpaid)).toEqual({ itemCount: 1, subtotal: 250, discount: 0, shippingFee: 40, surcharge: 50, paymentFee: 0, total: 340 });
    expect(orderTotals(delivered).total).toBe(620);
    expect(orderTotals({ ...unpaid, discounts: [{ label: "คูปองใหญ่", amount: 5000 }] }).total).toBe(90);
  });

  it("summarizes an order for the order picker", () => {
    expect(toOrderSummary(shipped)).toEqual({
      id: "BT2610-0001",
      channel: "website",
      status: "shipped",
      status_label: "จัดส่งแล้ว",
      ordered_at: "2026-10-20T07:32:00.000Z",
      item_count: 3,
      total_thb: 790,
    });
  });

  it("rejects an unknown product id and an unknown key in the data", () => {
    expect(() => orderFromFile({ ...shippedFile, items: [{ ...shippedFile.items[0]!, product_id: "p-999" }] }, productNames)).toThrow(
      "order BT2610-0001: unknown product p-999",
    );
    expect(OrderFileSchema.safeParse({ ...orderFiles[0], customer_name: "x" }).success).toBe(false);
  });
});

describe("productSourceDocument", () => {
  const product = (id: string) => {
    const found = catalog.products.find((entry) => entry.id === id);
    if (!found) throw new Error(id);
    return productSourceDocument(found, catalog);
  };

  it("renders a product with its category, price, usage and return rule as a shared, searchable document", () => {
    expect(product("p-003")).toEqual({
      sourceRef: "product:p-003",
      sourceType: "product",
      orderId: null,
      title: "สินค้า › ครัว › แก้วเซรามิกพร้อมฝา 350 มล.",
      content: [
        "ชื่อสินค้า: แก้วเซรามิกพร้อมฝา 350 มล. (รหัสสินค้า KIT-001)",
        "หมวดหมู่: ครัว (บ้านสบายดีคิทเช่น)",
        "ตัวเลือกและราคา:",
        "- สีขาว: 250 บาท (มีสินค้า)",
        "สต็อก: มีสินค้า",
        "รายละเอียด: แก้วเซรามิกเคลือบด้านพร้อมฝาไม้ไผ่",
        "วิธีใช้: ใช้กับไมโครเวฟได้ แต่ต้องถอดฝาไม้ไผ่ออกก่อน",
        "การดูแลรักษา: ตัวแก้วล้างด้วยเครื่องล้างจานได้ ฝาไม้ไผ่ให้ล้างด้วยมือ",
        "เงื่อนไขการคืน: คืนได้ภายใน 7 วันหลังได้รับสินค้า ถ้ายังไม่ได้ใช้และอยู่ในกล่องเดิม",
      ].join("\n"),
    });
  });

  it("renders variant sale prices with their promotion, restock and ship dates, the warranty and a bulky item", () => {
    expect(product("p-001").content).toContain(
      "- สีเขียวเซจ: ปกติ 390 บาท ลดเหลือ 350 บาท (สินค้าหมด คาดว่าสินค้าจะเข้า 5 พ.ย. 2569)\n" +
        "โปรโมชัน: 11.11 ลดส่งท้ายปี ตั้งแต่ 25 ต.ค. 2569 ถึง 11 พ.ย. 2569",
    );
    expect(product("p-001").content).toContain("การรับประกัน: 6 เดือน รับประกันฝาและซีลยางจากการใช้งานปกติ");
    expect(product("p-002").content).toContain("ราคา: 890 บาท\nสต็อก: มีสินค้า");
    expect(product("p-002").content).toContain("สินค้าชิ้นใหญ่: ใช่");
    // For a pre-order the date is when it ships, not a restock.
    expect(product("p-004").content).toContain("สต็อก: พรีออเดอร์ คาดว่าจะจัดส่งได้ 10 พ.ย. 2569");
  });

  it("renders food details, a Final Sale flag and a bundle's items", () => {
    const snack = catalog.products.find((entry) => entry.id === "p-002")!;
    const content = productSourceDocument(
      {
        ...snack,
        final_sale: true,
        allergens: "มีถั่วลิสง",
        shelf_life: { unopened: "12 เดือนนับจากวันผลิต", after_opening: "ใช้ภายใน 1 เดือนหลังเปิด", storage: "เก็บในที่แห้ง" },
        bundle_items: ["p-001", "p-003"],
      },
      catalog,
    ).content;
    expect(content).toContain("สินค้าในชุด: กระติกน้ำสแตนเลส 750 มล., แก้วเซรามิกพร้อมฝา 350 มล.");
    expect(content).toContain("อายุสินค้าและการเก็บรักษา: 12 เดือนนับจากวันผลิต ใช้ภายใน 1 เดือนหลังเปิด เก็บในที่แห้ง");
    expect(content).toContain("สารก่อภูมิแพ้: มีถั่วลิสง");
    expect(content).toContain("Final Sale: ใช่");
  });

  it("rejects a product in an unknown category, an unknown bundle item and an unknown key", () => {
    const file = CatalogFileSchema.parse(productFiles);
    const first = file.products[0]!;
    expect(() => catalogFromFile({ ...file, products: [{ ...first, category: "toys" }] })).toThrow("product p-001: unknown category toys");
    expect(() => catalogFromFile({ ...file, products: [{ ...first, bundle_items: ["p-999"] }] })).toThrow(
      "product p-001: unknown bundle item p-999",
    );
    expect(CatalogFileSchema.safeParse({ ...productFiles, products: [{ ...productFiles.products[0], color: "x" }] }).success).toBe(false);
  });
});
