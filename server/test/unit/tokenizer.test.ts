import { describe, expect, it } from "vitest";
import { normalizeText, toOrTsQuery, toSearchTokens, tokenize } from "../../src/search/tokenizer.js";

describe("tokenize", () => {
  it("segments Thai words (ICU dictionary) and drops stop words and particles", () => {
    expect(tokenize("พนักงานลาป่วยกี่วันถึงต้องมีใบรับรองแพทย์ครับ")).toEqual([
      "พนักงาน",
      "ลา",
      "ป่วย",
      "วัน",
      "ใบรับ",
      "รอง",
      "แพทย์",
    ]);
  });

  it("drops 1-character tokens and punctuation, keeps numbers and lower-cased English", () => {
    expect(tokenize("ระบบแสดง E-204 และ OTP 5 หลัก!")).toEqual(["ระบบ", "แสดง", "204", "otp", "หลัก"]);
  });

  it("never emits tsquery operators", () => {
    const tokens = tokenize("a & b | (ลา):* !ป่วย");
    expect(tokens).toEqual(["ลา", "ป่วย"]);
  });

  it("returns no token for small talk only", () => {
    expect(tokenize("ครับ ค่ะ นะ")).toEqual([]);
  });

  it("drops ไหร่ when the segmenter splits เท่าไหร่", () => {
    expect(tokenize("ค่ารักษาฟันเท่าไหร่คะ")).not.toContain("ไหร่");
  });
});

describe("normalizeText / toSearchTokens / toOrTsQuery", () => {
  it("normalizes case and whitespace", () => {
    expect(normalizeText("  Mali   HR\n\tแอป  ")).toBe("mali hr แอป");
  });

  it("joins tokens with spaces for storage", () => {
    expect(toSearchTokens("ดาวน์โหลดสลิปเงินเดือน")).toBe("ดาวน์โหลด สลิป เงิน เดือน");
  });

  it("builds an OR query of distinct tokens, or null", () => {
    expect(toOrTsQuery(["ลา", "ป่วย", "ลา"])).toBe("ลา | ป่วย");
    expect(toOrTsQuery([])).toBeNull();
  });
});
