import { describe, expect, it } from "vitest";
import { isQuoteInSource } from "../../src/answer/citations.js";

const SOURCE = "สยามขนส่งด่วน › การลา\nลาป่วยได้ 30 วันต่อปี\nต้องแนบใบรับรองแพทย์เมื่อลาป่วยติดต่อกันเกิน 2 วัน";

describe("isQuoteInSource", () => {
  it("accepts an exact substring", () => {
    expect(isQuoteInSource("ต้องแนบใบรับรองแพทย์เมื่อลาป่วยติดต่อกันเกิน 2 วัน", SOURCE)).toBe(true);
  });

  it("ignores whitespace differences, including across lines", () => {
    expect(isQuoteInSource("ต้องแนบใบรับรองแพทย์ เมื่อลาป่วยติดต่อกันเกิน 2วัน", SOURCE)).toBe(true);
    expect(isQuoteInSource("30 วันต่อปี ต้องแนบ", SOURCE)).toBe(true);
  });

  it("rejects a paraphrase, a changed number and an empty quote", () => {
    expect(isQuoteInSource("ต้องมีใบแพทย์เมื่อลาเกินสองวัน", SOURCE)).toBe(false);
    expect(isQuoteInSource("ลาป่วยติดต่อกันเกิน 3 วัน", SOURCE)).toBe(false);
    expect(isQuoteInSource("   ", SOURCE)).toBe(false);
  });
});
