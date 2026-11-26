import { describe, expect, it } from "vitest";
import { ApiRequestError } from "../api/errors";
import { describeAskError } from "./errors";
import { formatResetTime, nextBangkokMidnight } from "./format";
import { failureReasonLabel } from "./labels";
import { findQuoteRange, splitByQuote } from "./quote";
import { describeRedactions } from "./redaction";

describe("findQuoteRange", () => {
  it("matches a quote while ignoring whitespace differences", () => {
    const snippet = "ลาป่วยได้ 30 วันต่อปี ลาป่วยติดต่อกันเกิน  2 วัน\nต้องแนบใบรับรองแพทย์ ลากิจ 3 วัน";
    const range = findQuoteRange(snippet, "ลาป่วยติดต่อกันเกิน 2 วันต้องแนบใบรับรองแพทย์");
    expect(range).not.toBeNull();
    expect(snippet.slice(range!.start, range!.end)).toBe("ลาป่วยติดต่อกันเกิน  2 วัน\nต้องแนบใบรับรองแพทย์");
  });

  it("returns null when the quote is not in the snippet", () => {
    expect(findQuoteRange("abc", "xyz")).toBeNull();
    expect(splitByQuote("abc", "xyz")).toEqual([{ text: "abc", highlight: false }]);
  });
});

describe("describeRedactions", () => {
  it("names a single type without a count", () => {
    expect(describeRedactions([{ type: "phone", count: 1 }])).toBe("ระบบลบข้อมูลส่วนตัว 1 รายการ (เบอร์โทร) ออกก่อนประมวลผล");
  });

  it("lists counts per type when there are several types", () => {
    expect(
      describeRedactions([
        { type: "name", count: 2 },
        { type: "email", count: 1 },
      ]),
    ).toBe("ระบบลบข้อมูลส่วนตัว 3 รายการ (ชื่อ 2, อีเมล 1) ออกก่อนประมวลผล");
  });

  it("returns null when nothing was removed", () => {
    expect(describeRedactions([])).toBeNull();
  });
});

describe("failureReasonLabel", () => {
  it("maps eval reason codes to Thai and keeps the detail", () => {
    expect(failureReasonLabel("missing_fact: 2 วัน")).toBe("คำตอบขาดข้อเท็จจริงที่ต้องมี: 2 วัน");
    expect(failureReasonLabel("leaked_value: 300 เมตร")).toBe("คำตอบมีข้อความต้องห้าม: 300 เมตร");
    expect(failureReasonLabel("expected_not_found")).toBe("ควรตอบว่าไม่พบข้อมูล แต่ระบบตอบ");
    expect(failureReasonLabel("citation_unverified")).toBe("มีอ้างอิงที่ตรวจข้อความไม่ผ่าน");
  });

  it("labels reply_style failures with the failed check", () => {
    expect(failureReasonLabel("reply_style: source_marker")).toBe("คำตอบยังไม่พร้อมส่งลูกค้า: มีรหัสแหล่งข้อมูลหรือคำว่าฐานความรู้");
    expect(failureReasonLabel("reply_style: no_polite_particle")).toBe("คำตอบยังไม่พร้อมส่งลูกค้า: ไม่มีคำลงท้ายสุภาพ (ค่ะ/คะ/ครับ)");
    expect(failureReasonLabel("reply_style: too_long")).toBe("คำตอบยังไม่พร้อมส่งลูกค้า: ยาวเกิน 700 ตัวอักษร");
    expect(failureReasonLabel("reply_style: wrong_particle")).toBe("คำตอบยังไม่พร้อมส่งลูกค้า: ใช้คำลงท้ายไม่ตรงรูปแบบ (ต้องเป็น ค่ะ/คะ)");
    expect(failureReasonLabel("reply_style")).toBe("คำตอบยังไม่พร้อมส่งลูกค้า");
  });

  it("shows unknown codes as they are", () => {
    expect(failureReasonLabel("something_new: x")).toBe("something_new: x");
  });
});

describe("Bangkok reset time", () => {
  it("finds the next Bangkok midnight", () => {
    // 22:30 in Bangkok on 27 Oct → 00:00 on 28 Oct Bangkok = 17:00Z on 27 Oct.
    expect(nextBangkokMidnight(new Date("2026-10-27T15:30:00Z")).toISOString()).toBe("2026-10-27T17:00:00.000Z");
    expect(formatResetTime(new Date("2026-10-27T17:00:00Z"))).toBe("00:00 น. วันที่ 28 ต.ค. 2569 (เวลาประเทศไทย)");
  });

  it("uses Retry-After for the RATE_LIMITED message", () => {
    const error = new ApiRequestError({ status: 429, code: "RATE_LIMITED", message: "x", retryable: true, retryAfterSeconds: 5400 });
    const view = describeAskError(error, new Date("2026-10-27T15:30:00Z"));
    expect(view.title).toBe("วันนี้คุณถามครบโควตาแล้ว");
    expect(view.detail).toContain("ถามใหม่ได้หลัง 00:00 น. วันที่ 28 ต.ค. 2569 (เวลาประเทศไทย)");
    expect(view.canRetry).toBe(false);
  });

  it("treats a short Retry-After as the per-minute burst limit", () => {
    const error = new ApiRequestError({ status: 429, code: "RATE_LIMITED", message: "x", retryable: true, retryAfterSeconds: 42 });
    const view = describeAskError(error, new Date("2026-10-27T15:30:00Z"));
    expect(view.title).toBe("ถามถี่เกินไป");
    expect(view.detail).toBe("รอประมาณ 42 วินาที แล้วลองอีกครั้ง");
    expect(view.canRetry).toBe(true);
  });
});
