import { describe, expect, it } from "vitest";
import { parseManualFile } from "../../src/ingest/manual-loader.js";

const MANUAL = `---
id: returns
title: การคืนสินค้า
---
# การคืนสินค้า

บทนำที่ไม่ใช่ส่วนใด

## เงื่อนไขการคืน {#return-conditions}

ขอคืนได้ภายใน 7 วัน

### หมายเหตุ
สินค้าต้องอยู่ในกล่องเดิม

## ยกเลิกคำสั่งซื้อ {#cancel-order}
ยกเลิกได้ที่หน้าคำสั่งซื้อของฉัน
`;

describe("parseManualFile", () => {
  it("makes one document per ## section, keeping ### subsections", () => {
    expect(parseManualFile("returns", MANUAL)).toEqual([
      {
        sourceRef: "manual:returns#return-conditions",
        sourceType: "manual",
        orderId: null,
        title: "นโยบายร้าน › การคืนสินค้า › เงื่อนไขการคืน",
        content: "ขอคืนได้ภายใน 7 วัน\n\n### หมายเหตุ\nสินค้าต้องอยู่ในกล่องเดิม",
      },
      {
        sourceRef: "manual:returns#cancel-order",
        sourceType: "manual",
        orderId: null,
        title: "นโยบายร้าน › การคืนสินค้า › ยกเลิกคำสั่งซื้อ",
        content: "ยกเลิกได้ที่หน้าคำสั่งซื้อของฉัน",
      },
    ]);
  });

  it("rejects a heading without an anchor, a wrong id and duplicate anchors", () => {
    expect(() => parseManualFile("returns", MANUAL.replace(" {#cancel-order}", ""))).toThrow(/heading without \{#anchor\}/);
    expect(() => parseManualFile("shipping", MANUAL)).toThrow(/front matter id must be "shipping"/);
    expect(() => parseManualFile("returns", MANUAL.replace("{#cancel-order}", "{#return-conditions}"))).toThrow(/duplicate anchor/);
  });
});
