import { describe, expect, it } from "vitest";
import { redact } from "../../src/pii/redact.js";

const redacted = (text: string) => redact(text).text;

describe("keyword-anchored digit runs (any separators)", () => {
  it.each([
    ["phone in parentheses with +66", "โทร (+66) 82-551-0094 ครับ", "โทร [เบอร์โทร] ครับ"],
    ["landline with (66)", "ติดต่อ (66) 2 819 4473 ครับ", "ติดต่อ [เบอร์โทร] ครับ"],
    ["phone touching the keyword", "โทร.0624418805ครับ", "โทร.[เบอร์โทร]ครับ"],
    ["0066 prefix", "โทรจากต่างประเทศ 0066 81 553 2970 ครับ", "โทรจากต่างประเทศ [เบอร์โทร] ครับ"],
    ["en dashes with spaces", "มือถือ 098 – 662 – 1735 ครับ", "มือถือ [เบอร์โทร] ครับ"],
    ["slashes, second number after หรือ", "ติดต่อ 091 447 2583 หรือ 081/662/3047 ค่ะ", "ติดต่อ [เบอร์โทร] หรือ [เบอร์โทร] ค่ะ"],
    ["account after Acct No.", "Acct No. 3360918274", "Acct No. [เลขบัญชี]"],
    ["account far after the keyword", "เลขบัญชีของพนักงานที่ย้ายมาจากสาขาลาดกระบังคือ 5129047386 ครับ", "เลขบัญชีของพนักงานที่ย้ายมาจากสาขาลาดกระบังคือ [เลขบัญชี] ครับ"],
    ["account after ธ.<bank>", "ธ.ฟ้าใส 7319406285 ค่ะ", "ธ.ฟ้าใส [เลขบัญชี] ค่ะ"],
  ])("redacts a %s", (_label, text, expected) => {
    expect(redacted(text)).toBe(expected);
  });

  it("lets the nearest keyword decide what a number is", () => {
    expect(redacted("ติดต่อเรื่องเงินเดือน บัญชี 0812345679 ค่ะ")).toBe("ติดต่อเรื่องเงินเดือน บัญชี [เลขบัญชี] ค่ะ");
    expect(redacted("Tel 02-111-2222 / Acct No. 0891234567")).toBe("Tel [เบอร์โทร] / Acct No. [เลขบัญชี]");
  });

  it.each([
    "บัญชีลูกค้า ใบแจ้งหนี้เลขที่ 2026000456",
    "โทรมาเรื่องวันที่ 14/02/2568 เวลา 08.00-17.00",
    "หมายเลขเครื่อง 0965123480 คือแท็บเล็ตลงเวลา",
    "เบอร์ภายใน 1234 ต่อฝ่ายบุคคล",
    "โทรมา 3 ครั้ง ยอด 1,250,000 บาท",
  ])("keeps %s", (text) => {
    expect(redacted(text)).toBe(text);
  });
});

describe("national ids in any grouping", () => {
  it.each([
    ["slashes", "เลขบัตร 7/8459/78943/14/1 ค่ะ"],
    ["mixed spaces and dashes", "เลขประจำตัวประชาชน 7 8459-78943-14 1 ครับ"],
    ["odd grouping", "บัตรประชาชน 7-8459-78943-141 ค่ะ"],
    ["4-4-4-1 spaces", "เลขบัตรประชาชน 7845 9789 4314 1 ค่ะ"],
    ["in parentheses", "เลขบัตร (7 8459-78943-14 1) ค่ะ"],
    ["without any keyword", "ส่งมาแค่ 7845-97894-3141 ค่ะ"],
  ])("redacts an id with %s", (_label, text) => {
    expect(redact(text).summary).toEqual([{ type: "national_id", count: 1 }]);
  });

  it("keeps the parentheses around an id", () => {
    expect(redacted("เลขบัตร (7 8459-78943-14 1) ค่ะ")).toBe("เลขบัตร ([เลขบัตรประชาชน]) ค่ะ");
  });

  it.each([
    "เลขผู้เสียภาษีบริษัท 0-1055-56012-34-1",
    "เลขบัตร 7/8459/78943/14/2 ค่ะ",
  ])("keeps a company tax id or a wrong checksum: %s", (text) => {
    expect(redacted(text)).toBe(text);
  });
});

describe("spelled-out email", () => {
  it("redacts name at domain dot tld", () => {
    expect(redacted("เขียนแบบนี้ค่ะ busaba at inbox dot example")).toBe("เขียนแบบนี้ค่ะ [อีเมล]");
  });

  it("keeps ordinary English with at", () => {
    expect(redacted("meet at office tomorrow")).toBe("meet at office tomorrow");
  });
});

describe("structural name forms", () => {
  it.each([
    ["กระผม + name and surname", "กระผมวุฒิชัย ประทุมทอง ขอสอบถามเรื่องสิทธิ์", "กระผม[ชื่อ] ขอสอบถามเรื่องสิทธิ์"],
    ["เรา + name + เอง", "เราวิมลรัตน์เองค่ะ ส่งไฟล์แล้ว", "เรา[ชื่อ]เองค่ะ ส่งไฟล์แล้ว"],
    ["answering the phone", "สวัสดีค่ะ สุจิตราพูดค่ะ โทรจากฝ่ายบุคคล", "สวัสดีค่ะ [ชื่อ]พูดค่ะ โทรจากฝ่ายบุคคล"],
    ["a form field", "ผู้ติดต่อ: อำนาจ เหลืองอ่อน", "ผู้ติดต่อ: [ชื่อ]"],
    ["ชื่อ-สกุล", "ชื่อ-สกุล: จารุวรรณ ชื่นชม", "ชื่อ-สกุล: [ชื่อ]"],
    ["a signature", "ลงชื่อ เกรียงไกร (ผู้จัดการสาขา)", "ลงชื่อ [ชื่อ] (ผู้จัดการสาขา)"],
    ["two fields", "ผู้ขอ: ณัฐณิชา / ผู้อนุมัติ: ศราวุธ", "ผู้ขอ: [ชื่อ] / ผู้อนุมัติ: [ชื่อ]"],
    ["อ. (teacher)", "อ.วรเชษฐ์ ที่ปรึกษาบริษัทขอสิทธิ์", "อ.[ชื่อ] ที่ปรึกษาบริษัทขอสิทธิ์"],
    ["an acting rank", "ว่าที่ร.ต.สุทธิพงษ์ ภูมิใจ เพิ่งเริ่มงานวันนี้", "ว่าที่ร.ต.[ชื่อ] เพิ่งเริ่มงานวันนี้"],
    ["น้า + nickname", "น้าจำปีแม่บ้านขอลากิจ", "น้า[ชื่อ]แม่บ้านขอลากิจ"],
    ["เถ้าแก่ + nickname", "เถ้าแก่เฮงอยากอัปเกรดแพ็กเกจ", "เถ้าแก่[ชื่อ]อยากอัปเกรดแพ็กเกจ"],
    ["a quoted name after บอก", "ฝากบอก 'ไอซ์' ว่าคำขอผ่านแล้ว", "ฝากบอก '[ชื่อ]' ว่าคำขอผ่านแล้ว"],
    ["a name before an email", "สมคิด (somkid.p@mail.example) ขอสลิป", "[ชื่อ] ([อีเมล]) ขอสลิป"],
    ["Khun + Latin name", "Khun Jirawat will call back.", "Khun [ชื่อ] will call back."],
    ["a sign-off with a leading initial", "Regards,\nT. Siriwat\nHR Admin", "Regards,\n[ชื่อ]\nHR Admin"],
    ["a Latin name with an initial", "Citizen ID pending (Arthit K.)", "Citizen ID pending ([ชื่อ])"],
  ])("redacts %s", (_label, text, expected) => {
    expect(redacted(text)).toBe(expected);
  });

  it.each([
    "นายอำเภอขอหนังสือรับรองการทำงาน",
    "ขบวนนางสงกรานต์ทำให้สาขาปิดเร็ว",
    "ทางเรายืนยันตัวตนจากอีเมลที่ลงทะเบียน",
    "เราส่งไฟล์ให้แล้วค่ะ",
    "เราเปิดร้านจากเดิม 3 สาขา",
    "ฉันไม่เห็นปุ่มลางาน",
    "ดิฉัน เจ้าหน้าที่ฝ่ายบุคคลค่ะ",
    "ใครพูดคะ",
    "ตรวจคุณวุฒิพนักงานใหม่",
    "Upgrade to Plan B. today",
  ])("keeps %s", (text) => {
    expect(redacted(text)).toBe(text);
  });

  it("reads ต.บ้านใหม่ อ.เมือง as places, not names (it is now one address)", () => {
    expect(redacted("ที่อยู่ ต.บ้านใหม่ อ.เมือง จ.เชียงใหม่")).toBe("ที่อยู่ [ที่อยู่]");
  });
});
