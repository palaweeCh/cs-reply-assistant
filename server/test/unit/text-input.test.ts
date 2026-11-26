import { describe, expect, it } from "vitest";
import { redact } from "../../src/pii/redact.js";
import { cleanInput, emptyToUndefined } from "../../src/text-input.js";

describe("cleanInput", () => {
  it.each([
    ["zero-width space", "089​-123-4567", "089-123-4567"],
    ["zero-width joiner and word joiner", "a‍b⁠c", "abc"],
    ["soft hyphen", "089­123­4567", "0891234567"],
    ["byte order mark", "﻿ลาป่วย", "ลาป่วย"],
    ["full-width digits", "０８９-１２３-４５６７", "089-123-4567"],
    ["full-width at sign and letters", "somchai＠ｅｘａｍｐｌｅ.com", "somchai@example.com"],
    ["Thai digits", "๐๘๑ ๒๓๔ ๕๖๗๘", "081 234 5678"],
    ["Arabic-Indic digits", "٠٨١٢٣٤٥٦٧٨", "0812345678"],
    ["Myanmar digits", "၀၈၁", "081"],
  ])("normalizes %s", (_label, input, expected) => {
    expect(cleanInput(input)).toBe(expected);
  });

  it("keeps Thai SARA AM and tone marks intact (NFC, not NFKC)", () => {
    expect(cleanInput("ค่าจ้างประจำเดือน ทำโอที")).toBe("ค่าจ้างประจำเดือน ทำโอที");
  });

  it("maps empty strings to undefined only", () => {
    expect(emptyToUndefined("")).toBeUndefined();
    expect(emptyToUndefined("0")).toBe("0");
  });
});

describe("redact resists hidden and look-alike characters", () => {
  it.each([
    ["a zero-width space inside a phone", "โทร 089​-123-4567", "โทร [เบอร์โทร]"],
    ["a zero-width space inside an email", "ส่งที่ somchai​.r@siam.example", "ส่งที่ [อีเมล]"],
    ["a zero-width space inside a name", "คุณสม​ชาย แจ้งว่า", "คุณ[ชื่อ] แจ้งว่า"],
    ["full-width digits", "โทร ０８９-１２３-４５６７", "โทร [เบอร์โทร]"],
    ["a full-width at sign", "ส่งที่ somchai＠siam.example", "ส่งที่ [อีเมล]"],
    ["soft hyphens in a phone", "โทร 089­123­4567", "โทร [เบอร์โทร]"],
  ])("redacts %s", (_label, input, expected) => {
    expect(redact(input).text).toBe(expected);
  });
});
