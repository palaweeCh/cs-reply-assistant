import { describe, expect, it } from "vitest";
import { redactQuestion } from "../../src/answer/answer-service.js";
import { redact } from "../../src/pii/redact.js";

describe("ordinary questions are not redacted (and do not collide in the answer cache)", () => {
  it.each([
    "ลงชื่อออกงานไม่ได้",
    "ลงชื่อพักเที่ยงไม่ได้",
    "ชื่อโบนัสไม่ขึ้นในสลิป",
    "ชื่อสวัสดิการไม่ขึ้นในสลิป",
    "เปลี่ยนชื่อเอกสารแล้ว แต่ยังเห็นเอกสารเก่า",
    "ลงชื่อออกจากระบบแล้ว ทำไมออกเองบ่อย",
    "ตั้งชื่อรายการเงินเพิ่มได้ไหม",
    "แก้ชื่อกลุ่มอย่างไร",
    "ชื่อนโยบายการลาแก้ได้ที่ไหน",
    "ชื่อวันหยุดพิมพ์ผิด",
    "ผู้ส่ง: ระบบอัตโนมัติ",
    "วันลาซ้อนกับคำขอเดิมทำอย่างไร",
    "ติดป้ายพิเศษในรายงาน",
    "เลือกคำนำหน้า นาย, นาง, นางสาว หรือ Mr.",
    "บัญชีเงินเดือนงวด 25/10/2024 12.30",
    "บัญชีงวด 25-10-2567 ปิดไม่ได้",
    "บัญชีเงินเดือนงวด 1.11.2024",
  ])("keeps %s", (question) => {
    expect(redactQuestion(question).text).toBe(question);
  });

  it("gives two different questions two different redacted texts", () => {
    expect(redactQuestion("ลงชื่อออกงานไม่ได้").text).not.toBe(redactQuestion("ลงชื่อพักเที่ยงไม่ได้").text);
  });
});

describe("name forms that still count", () => {
  it.each([
    ["a signature with a whole-run name", "ลงชื่อ เกรียงไกร (ผู้จัดการสาขา)", "ลงชื่อ [ชื่อ] (ผู้จัดการสาขา)"],
    ["a signature with a colon", "ลงชื่อ: เกรียงไกร", "ลงชื่อ: [ชื่อ]"],
    ["a ชื่อ: field", "ชื่อ: จารุวรรณ ชื่นชม", "ชื่อ: [ชื่อ]"],
    ["someone described as named X", "คนที่ถามมาคือพนักงานชื่อสมศักดิ์ ค่ะ", "คนที่ถามมาคือพนักงานชื่อ[ชื่อ] ค่ะ"],
    ["a quoted name after ชื่อ", 'ลูกน้องชื่อ"เฟิร์น"ขอสลับกะ', 'ลูกน้องชื่อ"[ชื่อ]"ขอสลับกะ'],
    ["a first-person ชื่อ", "หนูชื่อลัดดาวัลย์ค่ะ เป็นแอดมินคนใหม่", "หนูชื่อ[ชื่อ]ค่ะ เป็นแอดมินคนใหม่"],
    ["a role word + ชื่อ", "แคชเชียร์ชื่ออัมพรลงเวลาไม่ทันค่ะ", "แคชเชียร์ชื่อ[ชื่อ]ลงเวลาไม่ทันค่ะ"],
    ["a standalone ชื่อ before contact details", "ชื่อ ศิรินทร์ เบอร์ 062-845-0091 ค่ะ", "ชื่อ [ชื่อ] เบอร์ [เบอร์โทร] ค่ะ"],
    ["a standalone ชื่อ before a particle", "บัญชี 5873304192 ชื่อณิชาภัทร ค่ะ", "บัญชี [เลขบัญชี] ชื่อ[ชื่อ] ค่ะ"],
  ])("redacts %s", (_label, text, expected) => {
    expect(redact(text).text).toBe(expected);
  });

  it("spreads a titled name to its other mentions but not a name found by a weak cue", () => {
    expect(redact("คุณศักดิ์ชัย แจ้งว่า พรุ่งนี้ศักดิ์ชัยจะเข้ามา").text).toBe("คุณ[ชื่อ] แจ้งว่า พรุ่งนี้[ชื่อ]จะเข้ามา");
    expect(redact("ผู้ส่ง: วิภาวดี แจ้งว่า ถนนวิภาวดีรถติด").text).toBe("ผู้ส่ง: [ชื่อ] แจ้งว่า ถนนวิภาวดีรถติด");
  });
});

describe("digit runs holding a date or a time", () => {
  it("still redacts an account number next to the same keyword", () => {
    expect(redact("บัญชีเงินเดือน 123-4-56789-0 งวด 25/10/2024").text).toBe("บัญชีเงินเดือน [เลขบัญชี] งวด 25/10/2024");
  });
});
