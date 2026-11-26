import { describe, expect, it } from "vitest";
import { redactChat } from "../../src/chats/chat-import.js";
import { contactsIn } from "../../src/ingest/data-files.js";
import { redact } from "../../src/pii/redact.js";

const redacted = (text: string, options?: Parameters<typeof redact>[1]) => redact(text, options).text;

describe("professional, role and colloquial titles", () => {
  it.each([
    ["ทพญ.ดารุณี ชูชื่น เป็นหัวหน้าผู้ช่วยทันตแพทย์ค่ะ", "ทพญ.[ชื่อ] เป็นหัวหน้าผู้ช่วยทันตแพทย์ค่ะ"],
    ["ดร.ชัยวัฒน์ ขอเข้าระบบด้วยสิทธิ์ผู้ดูแลครับ", "ดร.[ชื่อ] ขอเข้าระบบด้วยสิทธิ์ผู้ดูแลครับ"],
    ["ผศ.ดร.วิภาวรรณ ส่งเอกสารแล้ว", "ผศ.ดร.[ชื่อ] ส่งเอกสารแล้ว"],
    ["นพ.ธีระ แสงทอง ออกตรวจวันเสาร์", "นพ.[ชื่อ] ออกตรวจวันเสาร์"],
    ["ผจก.มานพ สาขาบางใหญ่ขอดูรายงาน", "ผจก.[ชื่อ] สาขาบางใหญ่ขอดูรายงาน"],
    ["หัวหน้ากฤษดายังไม่กดอนุมัติโอที", "หัวหน้า[ชื่อ]ยังไม่กดอนุมัติโอที"],
    ["ป้าสำเนียงแม่ครัวกะเช้าลงเวลาไม่ได้", "ป้า[ชื่อ]แม่ครัวกะเช้าลงเวลาไม่ได้"],
    ["เจ๊หมวยเจ้าของร้านถามเรื่องบิล", "เจ๊[ชื่อ]เจ้าของร้านถามเรื่องบิล"],
    ["เฮียตงฝากถามเรื่องสาขาใหม่", "เฮีย[ชื่อ]ฝากถามเรื่องสาขาใหม่"],
    ["ลุงสมพงษ์ยามกะดึกลืมลงเวลา", "ลุง[ชื่อ]ยามกะดึกลืมลงเวลา"],
  ])("redacts the name in %s", (text, expected) => {
    expect(redacted(text)).toBe(expected);
  });

  it.each([
    "รายงานประจำปี พ.ศ. 2569 พร้อมแล้ว",
    "เอกสารลงวันที่ ค.ศ. 2026",
    "หัวหน้าทีมอนุมัติแล้วค่ะ",
    "หัวหน้าสตูดิโอเชียงใหม่ถามมาว่าทำได้ไหม",
    "เพื่อนกดยอมรับแล้วหัวหน้าอนุมัติก็เรียบร้อย",
    "ติดป้ายชื่อหน้าห้องประชุม",
    "ให้พนักงานซ้อมใช้ระบบก่อน",
    "ร้านนางฟ้าเบเกอรี่สาขาใหม่จะเปิดเดือนหน้า",
    "บทนางเอกในโฆษณา",
    "คุณลุงช่วยดูให้หน่อย",
  ])("keeps ordinary words: %s", (text) => {
    expect(redacted(text)).toBe(text);
  });
});

describe("Latin names", () => {
  it.each([
    ["Ms. Napat Wongsa from the design team cannot log in.", "Ms. [ชื่อ] from the design team cannot log in."],
    ["ลูกจ้างชาวต่างชาติ Mr.Kyaw ยังไม่มีเลขบัตร", "ลูกจ้างชาวต่างชาติ Mr.[ชื่อ] ยังไม่มีเลขบัตร"],
    ["(Ms. Orawan)", "(Ms. [ชื่อ])"],
    ["Best regards, Pimlada S. (HR)", "Best regards, [ชื่อ] (HR)"],
    ["Regards,\nSomsak", "Regards,\n[ชื่อ]"],
  ])("redacts the name in %s", (text, expected) => {
    expect(redacted(text)).toBe(expected);
  });

  it.each(["Thanks, Team", "Regards, HR Team", "Thanks for your help", "Dr. appointment tomorrow"])(
    "keeps %s",
    (text) => {
      expect(redacted(text)).toBe(text);
    },
  );
});

describe("self-introductions", () => {
  it.each([
    ["สวัสดีค่ะ ดิฉันพัชรินทร์ วงศ์ไทย ฝ่ายบุคคลค่ะ", "สวัสดีค่ะ ดิฉัน[ชื่อ] ฝ่ายบุคคลค่ะ"],
    ["ผมสมชายครับ", "ผม[ชื่อ]ครับ"],
    ["หนูมะปรางจากร้านสาขาสองค่ะ", "หนู[ชื่อ]จากร้านสาขาสองค่ะ"],
  ])("redacts the name in %s", (text, expected) => {
    expect(redacted(text)).toBe(expected);
  });

  it.each(["ผมจะลองใหม่อีกครั้ง", "ดิฉันขอสอบถามเรื่องลา", "ผมสงสัยว่าทำไมเข้าไม่ได้", "หนูไม่เข้าใจเมนูนี้", "ผมลองแล้วครับ"])(
    "keeps %s",
    (text) => {
      expect(redacted(text)).toBe(text);
    },
  );
});

describe("names in quotes", () => {
  it("redacts quoted names after ชื่อ, ชื่อเล่น and น้อง, never the word ชื่อ itself", () => {
    expect(redacted('ลูกน้องชื่อ"เฟิร์น"ขอสลับกะ')).toBe('ลูกน้องชื่อ"[ชื่อ]"ขอสลับกะ');
    expect(redacted('พนักงานชื่อเล่น "ฝ้าย" ลืมลงเวลา')).toBe('พนักงานชื่อเล่น "[ชื่อ]" ลืมลงเวลา');
    expect(redacted('น้อง"ข้าวฟ่าง"ที่หน้าร้าน')).toBe('น้อง"[ชื่อ]"ที่หน้าร้าน');
  });

  it("keeps quoted button labels", () => {
    expect(redacted('กดปุ่ม "ลางาน" ที่หน้าหลัก')).toBe('กดปุ่ม "ลางาน" ที่หน้าหลัก');
  });
});

describe("name propagation", () => {
  it("redacts later untitled mentions of a name found in the same text", () => {
    expect(redacted("คุณศักดิ์ชัย แจ้งว่าลืมรหัส พรุ่งนี้ศักดิ์ชัยจะเข้าออฟฟิศ")).toBe(
      "คุณ[ชื่อ] แจ้งว่าลืมรหัส พรุ่งนี้[ชื่อ]จะเข้าออฟฟิศ",
    );
  });

  it("propagates across the messages of one chat transcript", () => {
    const chat = {
      id: "chat-x",
      office_id: "office-a",
      channel: "line" as const,
      started_at: "2026-03-01T09:00:00+07:00",
      customer: { name: "คุณสมหญิง" },
      messages: [
        { from: "customer" as const, text: "คุณยุทธนา ขอลาป่วยค่ะ", at: "2026-03-01T09:00:00+07:00" },
        { from: "agent" as const, text: "รับทราบครับ ยุทธนาลาได้อีก 3 วัน", at: "2026-03-01T09:05:00+07:00" },
      ],
    };
    expect(redactChat(chat, []).transcript.map((message) => message.text)).toEqual([
      "คุณ[ชื่อ] ขอลาป่วยค่ะ",
      "รับทราบครับ [ชื่อ]ลาได้อีก 3 วัน",
    ]);
  });

  it("finds a second title inside the same run of letters", () => {
    expect(redacted("ตอนนี้พี่โอ๋กับน้องมิ้นท์ช่วยกันกรอกไฟล์อยู่ค่ะ")).toBe("ตอนนี้พี่[ชื่อ]กับน้อง[ชื่อ]ช่วยกันกรอกไฟล์อยู่ค่ะ");
  });

  it("does not propagate a two-letter nickname into other words", () => {
    expect(redacted("เฮียตงฝากถาม ตงฉินเป็นชื่อร้าน")).toBe("เฮีย[ชื่อ]ฝากถาม ตงฉินเป็นชื่อร้าน");
  });

  it("rejects a sentence after a name as a surname", () => {
    expect(redacted("สวัสดีค่ะคุณจักรพันธ์ อาการนี้มักเกิดจากแอปเก่า")).toBe(
      "สวัสดีค่ะคุณ[ชื่อ] อาการนี้มักเกิดจากแอปเก่า",
    );
    expect(redacted("พนักงาน นางรัตนา ลาป่วย 3 วัน")).toBe("พนักงาน นาง[ชื่อ] ลาป่วย 3 วัน");
    // A run cut by a function word is a clause, whatever its first word.
    expect(redacted("คุณสมชาย เครื่องสแกนเสียแล้ว")).toBe("คุณ[ชื่อ] เครื่องสแกนเสียแล้ว");
  });
});

describe("phones, ids, emails and accounts in other formats", () => {
  it.each([
    ["เบอร์ร้าน (02) 591-3368 ค่ะ", "เบอร์ร้าน [เบอร์โทร] ค่ะ"],
    ["เบอร์บ้าน 0-2733-6158 นะคะ", "เบอร์บ้าน [เบอร์โทร] นะคะ"],
    ["Tel. +66 (0) 87 556 1290", "Tel. [เบอร์โทร]"],
    ["WhatsApp 66874461903 ครับ", "WhatsApp [เบอร์โทร] ครับ"],
    ["โทร 66-2-591-3368", "โทร [เบอร์โทร]"],
    ["เลขประจำตัวประชาชน 4.5211.90019.01.7 นะครับ", "เลขประจำตัวประชาชน [เลขบัตรประชาชน] นะครับ"],
    ["เลขบัตร 7845 9789 43141 ค่ะ", "เลขบัตร [เลขบัตรประชาชน] ค่ะ"],
    ["เขียนเป็น teerapong [at] mail.example ครับ", "เขียนเป็น [อีเมล] ครับ"],
    ["ส่งที่ somchai(at)mail(dot)example", "ส่งที่ [อีเมล]"],
    ["A/C 2209571846 (Napha Bank)", "A/C [เลขบัญชี] (Napha Bank)"],
    ["ธนาคารนาคาทอง 5873304192 ค่ะ", "ธนาคารนาคาทอง [เลขบัญชี] ค่ะ"],
    ["เลขบัญชีใหม่ 0952-841-376 ค่ะ", "เลขบัญชีใหม่ [เลขบัญชี] ค่ะ"],
  ])("redacts %s", (text, expected) => {
    expect(redacted(text)).toBe(expected);
  });

  it.each([
    "เลขประจำตัวผู้เสียภาษีของบริษัท 0105556012341 ค่ะ",
    "รหัสสินค้า 0891234567 ขนมปังโฮลวีท",
    "บาร์โค้ดสินค้า 0812-345-678 สแกนไม่ขึ้น",
    "SKU 0812345678 หมดสต็อก",
    "โทรหาซัพพอร์ตที่ 02-000-0100 ไม่ติดค่ะ",
    "ปี 66 ยอดขายดีขึ้น",
    "อีเมลกลาง support [at] malisoft.example",
    "ธนาคารเปิดทำการ 8:30 ถึง 15:30",
  ])("keeps %s", (text) => {
    expect(redacted(text)).toBe(text);
  });

  it("keeps an allowlisted company phone in any format", () => {
    expect(redacted("โทร 02 000 0199 ได้เลย", { allowlist: ["02-000-0199"] })).toBe("โทร 02 000 0199 ได้เลย");
    expect(redacted("โทร +66 2 000 0199", { allowlist: ["02-000-0199"] })).toBe("โทร +66 2 000 0199");
  });
});

describe("company contacts", () => {
  it("collects every email and phone in company.json, wherever it sits", () => {
    expect(
      contactsIn({
        name: "บริษัท มะลิซอฟต์ จำกัด",
        support: { phone: "02-000-0100", line: "@malihr", email: "help@malisoft.example" },
        escalation: [{ team: "ทีมขาย", contact: "sales@malisoft.example" }],
        hours: "09:00–18:00",
      }),
    ).toEqual(["02-000-0100", "help@malisoft.example", "sales@malisoft.example"]);
  });
});
