import { describe, expect, it } from "vitest";
import { MAX_REPLY_CHARS, failedReplyChecks, inReplyVoice } from "../../src/llm/reply-style.js";

describe("reply-style checks", () => {
  it("passes a customer-ready reply that names a team and a public contact", () => {
    const reply =
      "ผู้ดูแลระบบของออฟฟิศแก้ได้ค่ะ\n1. ไปที่เมนู ตั้งค่า › การลา\n2. กดบันทึก\n" +
      "หากขึ้น E-203 อีก ทีมบัญชีลูกค้าช่วยดูได้ที่ billing@malisoft.example ค่ะ";
    expect(failedReplyChecks(reply)).toEqual([]);
  });

  it("flags ครับ as the wrong particle: replies use the canonical ค่ะ / คะ form", () => {
    expect(failedReplyChecks("ทำได้ที่เมนู ตั้งค่า ครับ")).toEqual(["wrong_particle"]);
    expect(failedReplyChecks("ขอบคุณที่แจ้งเข้ามาค่ะ ต้องแนบใบรับรองแพทย์ครับ")).toEqual(["wrong_particle"]);
  });

  it("flags a reply with no polite particle", () => {
    expect(failedReplyChecks("ไปที่เมนู ตั้งค่า › การลา")).toEqual(["no_polite_particle"]);
  });

  it.each(["ตาม S1 ทำได้ค่ะ", "ตาม [S2] ทำได้ค่ะ", "ตามข้อ [1] ทำได้ค่ะ", "ในฐานความรู้ระบุไว้ค่ะ", "ตามแหล่งข้อมูลทำได้ค่ะ"])(
    "flags a source marker in %s",
    (reply) => {
      expect(failedReplyChecks(reply)).toEqual(["source_marker"]);
    },
  );

  it.each(["แจ้งทีมใน Slack แล้วค่ะ", "ส่งต่อที่ #cs-tier2 แล้วค่ะ", "เป็นเคส P1 ค่ะ", "ระดับ P3 ค่ะ"])(
    "flags an internal marker in %s",
    (reply) => {
      expect(failedReplyChecks(reply)).toEqual(["internal_marker"]);
    },
  );

  it("treats only a standalone P1–P3 as a priority code, and SSO or error codes as fine", () => {
    expect(failedReplyChecks("รุ่น AP10 และ SP1X ใช้ SSO ได้ แต่ขึ้น E-203 ค่ะ")).toEqual([]);
  });

  it("flags a reply over the length limit", () => {
    expect(failedReplyChecks(`${"ก".repeat(MAX_REPLY_CHARS - 3)}ค่ะ`)).toEqual([]);
    expect(failedReplyChecks(`${"ก".repeat(MAX_REPLY_CHARS - 2)}ค่ะ`)).toEqual(["too_long"]);
  });
});

describe("inReplyVoice", () => {
  it.each([
    ["ครับ in a statement becomes ค่ะ", "E-202 แปลว่าคำขอนี้ต้องแนบใบรับรองแพทย์ครับ", "E-202 แปลว่าคำขอนี้ต้องแนบใบรับรองแพทย์ค่ะ"],
    ["ครับ after ไหม becomes คะ", "ลองกดรีเซ็ตแล้วเข้าได้ไหมครับ", "ลองกดรีเซ็ตแล้วเข้าได้ไหมคะ"],
    ["ครับ after a spaced question word becomes คะ", "ใช้เมนูไหน ครับ", "ใช้เมนูไหน คะ"],
    ["ครับ before ? becomes คะ", "ส่งไฟล์มาได้ครับ?", "ส่งไฟล์มาได้คะ?"],
    ["นะครับ becomes นะคะ", "รอสักครู่นะครับ", "รอสักครู่นะคะ"],
    ["ครับผม becomes ค่ะ, and ผม in a ครับ sentence becomes ทางร้าน", "ครับผม เดี๋ยวผมเช็กให้ครับ", "ค่ะ เดี๋ยวทางร้านเช็กให้ค่ะ"],
    ["ดิฉัน becomes ทางร้าน", "ดิฉันตรวจสอบแล้วค่ะ", "ทางร้านตรวจสอบแล้วค่ะ"],
    ["ผม without ครับ is left alone (it can mean hair)", "ผมแนะนำให้กดรีเซ็ต", "ผมแนะนำให้กดรีเซ็ต"],
    ["the canonical form is left alone", "เข้าได้ไหมคะ ต้องแนบใบรับรองแพทย์ค่ะ", "เข้าได้ไหมคะ ต้องแนบใบรับรองแพทย์ค่ะ"],
  ])("%s", (_rule, sentence, expected) => {
    expect(inReplyVoice(sentence)).toBe(expected);
  });
});
