import { describe, expect, it } from "vitest";
import { redact } from "../../src/pii/redact.js";

const redacted = (text: string) => redact(text).text;

describe("a person named by their role in an order", () => {
  it.each([
    ["role + ชื่อ, no colon", "ขนส่งจะมาส่งอีกไหมคะ ผู้รับชื่อชาญวิทย์ ทองประเสริฐ ค่ะ", "ขนส่งจะมาส่งอีกไหมคะ ผู้รับชื่อ[ชื่อ] ค่ะ"],
    ["a slash between name and surname", "ลูกค้าชื่อ ปิยะนุช/สมบูรณ์ทรัพย์ ค่ะ", "ลูกค้าชื่อ [ชื่อ] ค่ะ"],
    ["ชื่อ + role + space", "ชื่อผู้รับ สุดารัตน์ ดวงดี ค่ะ", "ชื่อผู้รับ [ชื่อ] ค่ะ"],
    ["ชื่อ + a longer role", "ชื่อผู้สั่งซื้อ สมชาย ใจดี", "ชื่อผู้สั่งซื้อ [ชื่อ]"],
    ["role + colon", "ผู้สั่ง: วิภา ศรีสุข", "ผู้สั่ง: [ชื่อ]"],
    ["a relative named for the account", "เจ้าของบัญชีชื่อมาลี ทองดี ค่ะ", "เจ้าของบัญชีชื่อ[ชื่อ] ค่ะ"],
  ])("redacts %s", (_label, text, expected) => {
    expect(redacted(text)).toBe(expected);
  });

  it.each([
    ["Recipient", "Recipient: Siriporn Chaiwong", "Recipient: [ชื่อ]"],
    ["Customer", "Customer: Kanokwan Jaidee, tel 0900008123", "Customer: [ชื่อ], tel [เบอร์โทร]"],
    ["Name", "Name: Wanchai Saelim\nTel: +66 90 000 4682", "Name: [ชื่อ]\nTel: [เบอร์โทร]"],
  ])("redacts an English %s field", (_label, text, expected) => {
    expect(redacted(text)).toBe(expected);
  });

  it.each([
    "ผู้รับชื่ออะไรคะ",
    "ชื่อผู้รับผิดค่ะ ต้องแก้ยังไง",
    "ชื่อผู้รับไม่ตรงกับบัตร",
    "ชื่อผู้รับผิดชอบคือใคร",
    "ชื่อลูกค้าในระบบไม่ขึ้น",
    "ผู้รับชื่อเดียวกับผู้สั่งได้ไหม",
    "ชื่อบัญชีที่รับเงินคืนต้องตรงกับชื่อผู้สั่งซื้อหรือชื่อเจ้าของบัญชีที่ใช้โอนชำระ",
    "ลูกค้า: พัสดุยังไม่มาเลยค่ะ",
    "Product name: Cozy Pillow",
  ])("keeps %s", (text) => {
    expect(redacted(text)).toBe(text);
  });
});

describe("a nickname that runs into the next word", () => {
  it.each([
    ["พี่แนนข้างบ้านรับพัสดุแทนให้บ่อยค่ะ", "พี่[ชื่อ]ข้างบ้านรับพัสดุแทนให้บ่อยค่ะ"],
    ["พี่ฟิล์มข้างบ้านรับพัสดุแทนให้บ่อยครับ", "พี่[ชื่อ]ข้างบ้านรับพัสดุแทนให้บ่อยครับ"],
    ["พี่เมย์ข้างบ้านรับพัสดุแทนให้บ่อยค่ะ", "พี่[ชื่อ]ข้างบ้านรับพัสดุแทนให้บ่อยค่ะ"],
    ["พี่ต้อมข้างบ้านรับพัสดุแทนให้บ่อยครับ", "พี่[ชื่อ]ข้างบ้านรับพัสดุแทนให้บ่อยครับ"],
    ["น้องจอยที่ทำงานรับแทนได้ค่ะ", "น้อง[ชื่อ]ที่ทำงานรับแทนได้ค่ะ"],
  ])("cuts at the following word: %s", (text, expected) => {
    expect(redacted(text)).toBe(expected);
  });

  it("reads a nickname that is also a formal-title compound (นางฟ้า, นายเอก)", () => {
    expect(redacted("น้องฟ้า ๐๙๐-๐๐๐-๗๒๔๘ หรือพี่เอกที่ร้านรับแทนได้ค่ะ")).toBe("น้อง[ชื่อ] [เบอร์โทร] หรือพี่[ชื่อ]ที่ร้านรับแทนได้ค่ะ");
  });

  it("keeps nicknames the segmenter already splits", () => {
    expect(redacted("พี่โอ๋กับน้องมิ้นท์")).toBe("พี่[ชื่อ]กับน้อง[ชื่อ]");
  });

  it.each(["น้องใหม่ทำงานวันแรก", "พี่เลี้ยงเด็กรับของแทนได้ไหม", "พี่ส่งของให้หน่อย"])("keeps %s", (text) => {
    expect(redacted(text)).toBe(text);
  });
});

describe("words a title rule must not read as a name", () => {
  it.each([
    ["a particle after หนู", "ส่งในนามบริษัท ไม่ใช่ชื่อหนูนะคะ"],
    ["weekday abbreviations after อ.", "รอบส่ง อ. พฤ. ส. นะคะ"],
    ["a product model named like a person", "หมอนข้างรุ่นคุณนาย ไซซ์ L กับ XL ต่างกันยังไงคะ"],
  ])("keeps %s", (_label, text) => {
    expect(redacted(text)).toBe(text);
  });

  it("still reads a dotted title before a name", () => {
    expect(redacted("อ.สมชาย ส่งเกรดแล้ว")).toBe("อ.[ชื่อ] ส่งเกรดแล้ว");
  });
});
