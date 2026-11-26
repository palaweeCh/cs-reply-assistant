import { describe, expect, it } from "vitest";
import { caseDetailsIn, containsCaseValue } from "../../src/chats/case-details.js";
import { answerOf, questionOf } from "../../src/llm/extractive-chat-summarizer.js";

describe("caseDetailsIn", () => {
  it.each([
    ["order_number", "ออเดอร์ BT2610-0142 ของคุณส่งแล้วครับ"],
    ["tracking_number", "เลขพัสดุ SW123456789TH ครับ"],
    ["tracking_number", "ด่วนจี๋ DJ12345678 ส่วนอีกกล่อง MR-123456 ครับ"],
    ["tracking_number", "เลขออเดอร์มาร์เก็ตเพลส MPRA1B2C3D4 ค่ะ"],
    ["tracking_number", "ได้เลขพัสดุ PT534424512 มาตั้งแต่เมื่อวานซืน"],
    ["date", "ส่งไปเมื่อ 19 ต.ค. แล้วครับ"],
    ["date", "ของจะถึงวันที่ 23 ครับ"],
    ["date", "โอนมาเมื่อ 20/10 ครับ"],
    ["amount", "ได้รับยอดโอน 1,290 บาทแล้วครับ"],
    ["amount", "คืนเงิน 350 บาทเข้าบัญชีแล้วค่ะ"],
    ["amount", "ส่วนต่าง 12.50 บาทค่ะ"],
    ["amount", "ส่วนต่าง 11 บาท จะโอนคืนตามบัญชีที่แจ้งค่ะ"],
    ["amount", "โอนเกินมา 11 บาทค่ะ"],
    ["side_remark", "อีกเรื่อง ไม่ต้องส่งรูปบัตรประชาชนมานะครับ"],
    ["side_remark", "ป.ล. วันนี้ร้านปิดเร็วค่ะ"],
  ])("finds %s in %s", (kind, text) => {
    expect(caseDetailsIn(text)).toContain(kind);
  });

  it.each([
    "ส่งธรรมดาใช้เวลา 2–4 วันทำการหลังส่งพัสดุครับ",
    "ค่าจัดส่งแบบส่งธรรมดาคือ 40 บาทต่อคำสั่งซื้อ",
    "ส่งฟรีเมื่อยอดสินค้าหลังหักส่วนลดครบ 500 บาทขึ้นไป",
    "ทางร้านตัดรอบส่งของทุกวันที่ 25",
    "คืนเงินภายใน 7 วันทำการหลังได้รับสินค้าคืน",
    "ใช้คูปอง NEWBIE100 ได้ 1 ใบต่อคำสั่งซื้อ",
  ])("treats a general rule as general: %s", (text) => {
    expect(caseDetailsIn(text)).toEqual([]);
  });
});

describe("containsCaseValue", () => {
  it("finds a listed value whatever the spacing, but not inside a longer number", () => {
    expect(containsCaseValue("ส่วนต่าง 1 บาท เข้าเครดิตร้านแล้ว", "1 บาท")).toBe(true);
    expect(containsCaseValue("ยอด1,350บาท", "1,350 บาท")).toBe(true);
    expect(containsCaseValue("ส่วนต่าง 11 บาท", "1 บาท")).toBe(false);
    expect(containsCaseValue("ราคา 1,201 บาท", "201 บาท")).toBe(false);
    expect(containsCaseValue("เลขที่ BT2512-06180", "BT2512-0618")).toBe(false);
    expect(containsCaseValue("คำสั่งซื้อ BT2512-0618 ค่ะ", "BT2512-0618")).toBe(true);
  });
});

describe("extractive chat summary of a case", () => {
  const transcript = [
    { from: "customer" as const, text: "ออเดอร์ BT2610-0003 ยังไม่ถึงเลยครับ ส่งธรรมดาใช้กี่วันครับ", at: "2026-03-15T09:00:00+07:00" },
    {
      from: "agent" as const,
      text: "ส่งธรรมดาใช้เวลา 2–4 วันทำการหลังส่งพัสดุครับ ออเดอร์ของคุณส่งไปเมื่อ 19 ต.ค. แล้วครับ อีกเรื่อง ไม่ต้องส่งรูปบัตรประชาชนมาให้ทางร้านนะครับ",
      at: "2026-03-15T09:20:00+07:00",
    },
  ];

  it("keeps only the general sentences of the question and the answer", () => {
    expect(questionOf(transcript)).toBe("ส่งธรรมดาใช้กี่วัน");
    expect(answerOf(transcript)).toBe("ส่งธรรมดาใช้เวลา 2–4 วันทำการหลังส่งพัสดุครับ");
  });
});
