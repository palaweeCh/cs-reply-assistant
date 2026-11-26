import { describe, expect, it } from "vitest";
import { applyPoliteness } from "./politeness";

describe("applyPoliteness", () => {
  it("leaves the server's ค่ะ/คะ text as is for ka", () => {
    const text = "ตรวจได้ที่เมนู ตั้งค่า › การลา ค่ะ";
    expect(applyPoliteness(text, "ka")).toBe(text);
  });

  it("turns ค่ะ and คะ at the end of a word into ครับ", () => {
    expect(applyPoliteness("ทำได้ค่ะ", "krab")).toBe("ทำได้ครับ");
    expect(applyPoliteness("ทำได้ค่ะ ขั้นแรกให้กดลืมรหัสผ่าน", "krab")).toBe("ทำได้ครับ ขั้นแรกให้กดลืมรหัสผ่าน");
    expect(applyPoliteness("สะดวกไหมคะ?", "krab")).toBe("สะดวกไหมครับ?");
    expect(applyPoliteness("ได้ค่ะ, ไม่มีค่าใช้จ่าย", "krab")).toBe("ได้ครับ, ไม่มีค่าใช้จ่าย");
    expect(applyPoliteness("ขั้นที่ 1 กดตั้งค่าค่ะ\n2. เลือกการลา", "krab")).toBe("ขั้นที่ 1 กดตั้งค่าครับ\n2. เลือกการลา");
  });

  it("turns ค่ะ into ครับ even when the next sentence runs on without a space", () => {
    expect(applyPoliteness("ได้ค่ะหากยัง", "krab")).toBe("ได้ครับหากยัง");
    expect(applyPoliteness("ส่งได้เลยค่ะหากยังติดปัญหา แจ้งกลับมาได้เลยนะคะ", "krab")).toBe(
      "ส่งได้เลยครับหากยังติดปัญหา แจ้งกลับมาได้เลยนะครับ",
    );
  });

  it("keeps words that start with คะ", () => {
    expect(applyPoliteness("คะเน", "krab")).toBe("คะเน");
    expect(applyPoliteness("คะนอง", "krab")).toBe("คะนอง");
    expect(applyPoliteness("ช่วยคะเนเวลาให้หน่อยนะคะ", "krab")).toBe("ช่วยคะเนเวลาให้หน่อยนะครับ");
  });

  it("turns นะคะ into นะครับ", () => {
    expect(applyPoliteness("ขออภัยที่ให้รอนะคะ เดี๋ยวแจ้งกลับค่ะ", "krab")).toBe("ขออภัยที่ให้รอนะครับ เดี๋ยวแจ้งกลับครับ");
  });

  it("does not touch words that only contain the letters", () => {
    expect(applyPoliteness("คะแนนประเมินขึ้นแล้วค่ะ", "krab")).toBe("คะแนนประเมินขึ้นแล้วครับ");
    expect(applyPoliteness("ค่าเริ่มต้นคือ 3 วัน", "krab")).toBe("ค่าเริ่มต้นคือ 3 วัน");
    expect(applyPoliteness("เคะ", "krab")).toBe("เคะ");
  });

  it("turns ดิฉัน into ผม and leaves ครับ alone", () => {
    expect(applyPoliteness("ดิฉันตรวจให้แล้วค่ะ", "krab")).toBe("ผมตรวจให้แล้วครับ");
    expect(applyPoliteness("ได้ครับ", "krab")).toBe("ได้ครับ");
  });
});
