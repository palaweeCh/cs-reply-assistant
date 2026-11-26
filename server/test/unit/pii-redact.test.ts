import { describe, expect, it } from "vitest";
import { mergeSummaries, namePartsOf, redact, withoutPlaceholders } from "../../src/pii/redact.js";
import { isValidThaiNationalId } from "../../src/pii/thai-national-id.js";

describe("isValidThaiNationalId", () => {
  it.each(["1234567890121", "3101234567893", "1-2345-67890-12-1", "3 1012 34567 89 3"])("accepts %s", (value) => {
    expect(isValidThaiNationalId(value)).toBe(true);
  });

  it.each([
    ["wrong check digit", "1234567890122"],
    ["12 digits", "123456789012"],
    ["14 digits", "12345678901210"],
    ["letters", "12345678901a1"],
  ])("rejects %s", (_label, value) => {
    expect(isValidThaiNationalId(value)).toBe(false);
  });
});

describe("redact — national id", () => {
  it("redacts a valid id written with dashes", () => {
    const result = redact("เลขบัตร 3-1012-34567-89-3 ค่ะ");
    expect(result.text).toBe("เลขบัตร [เลขบัตรประชาชน] ค่ะ");
    expect(result.summary).toEqual([{ type: "national_id", count: 1 }]);
  });

  it("redacts a valid id written as 13 digits and with spaces", () => {
    expect(redact("1234567890121").text).toBe("[เลขบัตรประชาชน]");
    expect(redact("บัตร 3 1012 34567 89 3").text).toBe("บัตร [เลขบัตรประชาชน]");
  });

  it("keeps a 13-digit number whose checksum is wrong", () => {
    const result = redact("เลขอ้างอิง 1234567890122");
    expect(result.text).toBe("เลขอ้างอิง 1234567890122");
    expect(result.summary).toEqual([]);
  });
});

describe("redact — phone", () => {
  it.each([
    ["0891234567", "โทร [เบอร์โทร]"],
    ["089-123-4567", "โทร [เบอร์โทร]"],
    ["089 123 4567", "โทร [เบอร์โทร]"],
    ["08-9123-4567", "โทร [เบอร์โทร]"],
    ["061-234-5678", "โทร [เบอร์โทร]"],
    ["02-123-4567", "โทร [เบอร์โทร]"],
    ["021234567", "โทร [เบอร์โทร]"],
    ["+66 81 234 5678", "โทร [เบอร์โทร]"],
    ["+66812345678", "โทร [เบอร์โทร]"],
    ["+66 2 123 4567", "โทร [เบอร์โทร]"],
  ])("redacts %s", (phone, expected) => {
    expect(redact(`โทร ${phone}`).text).toBe(expected);
  });

  it("does not take a mobile prefix out of a longer digit run", () => {
    expect(redact("รหัสอ้างอิง 08912345678901").text).toBe("รหัสอ้างอิง 08912345678901");
  });
});

describe("redact — email and bank account", () => {
  it("redacts an email", () => {
    expect(redact("ส่งมาที่ somchai.r@siam-express.example นะคะ").text).toBe("ส่งมาที่ [อีเมล] นะคะ");
  });

  it("keeps allowlisted company contacts", () => {
    const result = redact("ติดต่อ billing@malisoft.example หรือ a.b@customer.example", {
      allowlist: ["billing@malisoft.example"],
    });
    expect(result.text).toBe("ติดต่อ billing@malisoft.example หรือ [อีเมล]");
  });

  it("keeps role mailboxes that belong to no person", () => {
    expect(redact("อีเมลจาก no-reply@malihr.example และ support@customer.example").text).toBe(
      "อีเมลจาก no-reply@malihr.example และ support@customer.example",
    );
    expect(redact("ส่งถึง supachai.ch@pixelview.example").text).toBe("ส่งถึง [อีเมล]");
  });

  it("redacts a bank account in xxx-x-xxxxx-x form", () => {
    expect(redact("โอนเข้า 123-4-56789-0 ค่ะ").text).toBe("โอนเข้า [เลขบัญชี] ค่ะ");
  });

  it("redacts 10–12 plain digits after บัญชี words, including uppercase-free wording without dashes", () => {
    expect(redact("โอนเข้าบัญชีธนาคาร 0123456789 นะคะ").text).toBe("โอนเข้าบัญชีธนาคาร [เลขบัญชี] นะคะ");
  });

  it("redacts an uppercase email", () => {
    expect(redact("ส่งถึง SOMCHAI.R@SIAM-EXPRESS.EXAMPLE").text).toBe("ส่งถึง [อีเมล]");
  });

  it("redacts 10–12 plain digits after the word บัญชี", () => {
    expect(redact("เลขบัญชี 1234567890 ธนาคารสมมติ A").text).toBe("เลขบัญชี [เลขบัญชี] ธนาคารสมมติ A");
    expect(redact("บัญชีออมทรัพย์ 123456789012").text).toBe("บัญชีออมทรัพย์ [เลขบัญชี]");
  });

  it("redacts other dashed groups totalling 10–12 digits", () => {
    expect(redact("บช 12-345678-9012").text).toBe("บช [เลขบัญชี]");
  });
});

describe("redact — names", () => {
  it.each([
    ["นายสมชาย ใจดี โทรมา", "นาย[ชื่อ] โทรมา"],
    ["นางสาวพิมพ์ชนก ใจดี แจ้งว่า", "นางสาว[ชื่อ] แจ้งว่า"],
    ["น.ส.อรทัย ขอเปลี่ยนบัญชี", "น.ส.[ชื่อ] ขอเปลี่ยนบัญชี"],
    ["ด.ญ.ใบเตย สุขใจ เป็นบุตรของพนักงาน", "ด.ญ.[ชื่อ] เป็นบุตรของพนักงาน"],
    ["คุณวิภาค่ะ", "คุณ[ชื่อ]ค่ะ"],
    ["คุณ สมศักดิ์ แจ้งว่า", "คุณ [ชื่อ] แจ้งว่า"],
  ])("redacts the name in %s", (text, expected) => {
    expect(redact(text).text).toBe(expected);
  });

  it("stops the name at a verb written without a space", () => {
    expect(redact("คุณสมชายแจ้งว่าเข้าระบบไม่ได้").text).toBe("คุณ[ชื่อ]แจ้งว่าเข้าระบบไม่ได้");
  });

  it("does not take a following verb as the surname", () => {
    expect(redact("คุณสมชาย ขอสอบถามเรื่องลา").text).toBe("คุณ[ชื่อ] ขอสอบถามเรื่องลา");
  });

  it("redacts exact known names anywhere", () => {
    const result = redact("ดิฉันพิมพ์ชนกจากฝ่ายบุคคล", { knownNames: ["พิมพ์ชนก", "ใจดี"] });
    expect(result.text).toBe("ดิฉัน[ชื่อ]จากฝ่ายบุคคล");
    expect(result.summary).toEqual([{ type: "name", count: 1 }]);
  });

  it.each([
    "ขอบคุณมากค่ะ",
    "ขอบคุณค่ะ",
    "คุณภาพของข้อมูล",
    "ตรวจคุณสมบัติพนักงาน",
    "นายจ้างต้องจ่ายค่าล่วงเวลา",
    "คุณลูกค้าสามารถกดลืมรหัสผ่าน",
    "คุณสามารถกดปุ่มลางานได้",
    "ปรึกษาทนายความของบริษัท",
    "กดอนุมัติจ่ายรอบเดือนมิถุนายนไปแล้ว",
    "เงินเดือนงวดมิถุนายน 2026",
  ])("does not treat ordinary words as a name: %s", (text) => {
    expect(redact(text).text).toBe(text);
  });
});

describe("redact — false-positive guards", () => {
  it.each([
    "เงินเดือน 15,000 บาท",
    "ยอดรวม 1,250,000.50 บาท",
    "วันที่ 2026-03-02 เวลา 09:15",
    "ทำงาน 08:00–17:00 น.",
    "พนักงาน 320 คน",
    "ระบบแสดงรหัส E-102 และ E-204",
    "เมนู ตั้งค่า › นโยบายการลา › โควตาวันลา",
    "ลาป่วยติดต่อกันเกิน 2 วัน",
    "ใบแจ้งหนี้ INV-2026-000123",
    "ตัดรอบวันที่ 20 จ่ายวันที่ 25",
  ])("keeps %s", (text) => {
    const result = redact(text);
    expect(result.text).toBe(text);
    expect(result.spans).toEqual([]);
  });
});

describe("redact — mixed message", () => {
  it("redacts every kind once and reports counts by type", () => {
    const text = "นายธนา มั่นคง โทร 081-234-5678 อีเมล thana@example.com บัตร 1234567890121 บัญชี 123-4-56789-0";
    const result = redact(text);
    expect(result.text).toBe("นาย[ชื่อ] โทร [เบอร์โทร] อีเมล [อีเมล] บัตร [เลขบัตรประชาชน] บัญชี [เลขบัญชี]");
    expect(result.summary).toEqual([
      { type: "name", count: 1 },
      { type: "phone", count: 1 },
      { type: "national_id", count: 1 },
      { type: "email", count: 1 },
      { type: "bank_account", count: 1 },
    ]);
    expect(result.spans.map((span) => span.value)).toEqual([
      "ธนา มั่นคง",
      "081-234-5678",
      "thana@example.com",
      "1234567890121",
      "123-4-56789-0",
    ]);
  });
});

describe("namePartsOf / mergeSummaries", () => {
  it("strips the title and splits name parts", () => {
    expect(namePartsOf("นางสาวพิมพ์ชนก ใจดี")).toEqual(["พิมพ์ชนก", "ใจดี"]);
    expect(namePartsOf("น.ส.อรทัย แก้วใส")).toEqual(["อรทัย", "แก้วใส"]);
    expect(namePartsOf("คุณวิภา")).toEqual(["วิภา"]);
  });

  it("adds summaries by type in a fixed order", () => {
    expect(
      mergeSummaries([
        [{ type: "phone", count: 1 }],
        [
          { type: "name", count: 2 },
          { type: "phone", count: 1 },
        ],
      ]),
    ).toEqual([
      { type: "name", count: 2 },
      { type: "phone", count: 2 },
    ]);
  });
});

describe("redact — names followed by a role", () => {
  it("stops the name before a role word", () => {
    expect(redact("ติดต่อคุณวรรณาผู้ดูแลบัญชีได้ค่ะ").text).toBe("ติดต่อคุณ[ชื่อ]ผู้ดูแลบัญชีได้ค่ะ");
  });
});

describe("withoutPlaceholders", () => {
  it("drops every placeholder and tidies spaces", () => {
    expect(withoutPlaceholders("คุณ[ชื่อ] โทร [เบอร์โทร] ลาป่วยกี่วัน [อีเมล]")).toBe("คุณ โทร ลาป่วยกี่วัน");
  });
});

describe("redact — Thai digits and dotted groups", () => {
  it("redacts a phone written in Thai digits (digits are cleaned to ASCII first)", () => {
    const result = redact("โทร ๐๘๑-๒๓๔-๕๖๗๘ ค่ะ");
    expect(result.text).toBe("โทร [เบอร์โทร] ค่ะ");
    expect(result.spans).toEqual([{ type: "phone", start: 4, end: 16, value: "081-234-5678" }]);
  });

  it("redacts a national id written in Thai digits", () => {
    expect(redact("บัตร ๑๒๓๔๕๖๗๘๙๐๑๒๑").text).toBe("บัตร [เลขบัตรประชาชน]");
  });

  it("redacts a phone grouped with dots, but not a decimal amount", () => {
    expect(redact("โทร 081.234.5678").text).toBe("โทร [เบอร์โทร]");
    expect(redact("อัตรา 0.15 เท่า ยอด 812.50 บาท").text).toBe("อัตรา 0.15 เท่า ยอด 812.50 บาท");
  });
});

describe("redact — nicknames and the word ชื่อ", () => {
  it.each([
    ["เบอร์ของน้องกอล์ฟคือ 089-396-4100", "เบอร์ของน้อง[ชื่อ]คือ [เบอร์โทร]"],
    ["พี่แนนหัวหน้าทีมฝากถามครับ", "พี่[ชื่อ]หัวหน้าทีมฝากถามครับ"],
    ["แจ้งไว้ก่อนว่าน้องฟิล์มเปลี่ยนไปรับเงินบัญชีใหม่", "แจ้งไว้ก่อนว่าน้อง[ชื่อ]เปลี่ยนไปรับเงินบัญชีใหม่"],
    ["เรื่องนี้พนักงานชื่อไพศาล ศรีสุวรรณ แจ้งเข้ามา", "เรื่องนี้พนักงานชื่อ[ชื่อ] แจ้งเข้ามา"],
    ["คนที่ถามมาคือพนักงานชื่อประภาพร ค่ะ", "คนที่ถามมาคือพนักงานชื่อ[ชื่อ] ค่ะ"],
  ])("redacts the name in %s", (text, expected) => {
    expect(redact(text).text).toBe(expected);
  });

  it("does not take a word after a nickname as a surname", () => {
    expect(redact("ติดต่อน้องต่าย ที่เบอร์เดิม").text).toBe("ติดต่อน้อง[ชื่อ] ที่เบอร์เดิม");
    // After a formal title the same shape is a surname; nicknames never have one.
    expect(redact("โทรหาน้องเมย์ ศรีสุข").text).toBe("โทรหาน้อง[ชื่อ] ศรีสุข");
    expect(redact("โทรหาคุณเมย์ ศรีสุข").text).toBe("โทรหาคุณ[ชื่อ]");
  });

  it.each([
    "รบกวนพี่ช่วยดูให้หน่อยครับ",
    "น้องใหม่ที่เข้างานเดือนนี้",
    "ให้พี่เลี้ยงช่วยสอนใช้แอป",
    "พี่ๆ ทีมงานช่วยตรวจสอบ",
    "น้องเขายังเข้าแอปไม่ได้",
    "แจ้งน้องทางไลน์แทน",
    "กรอกชื่อพนักงานให้ตรงกับบัตร",
    "แก้ชื่อผู้ส่งที่ปรากฏในอีเมล",
    "ดูรายชื่อพนักงานที่เมนูพนักงาน",
    "เชื่อมต่อระบบด้วย API",
    "เลขที่ใบแจ้งหนี้ในระบบบัญชีของเราคือ 2026000123 ครับ",
    "พี่ๆ ในทีมช่วยกันตรวจ",
    "น้องเค้ายังไม่ได้รับสลิป",
    "แจ้งน้องทุกคนในสาขา",
    "แก้ชื่อบริษัทในหัวสลิป",
    "เปลี่ยนชื่อไฟล์ก่อนอัปโหลด",
    "ชื่อเมนูเปลี่ยนในเวอร์ชันใหม่",
    "กรอกชื่อผู้ใช้และรหัสผ่าน",
    "บัญชีของเรา ใบแจ้งหนี้เลขที่ 2026000456",
  ])("keeps ordinary use of พี่/น้อง/ชื่อ/บัญชี: %s", (text) => {
    expect(redact(text).text).toBe(text);
  });
});
