import { describe, expect, it } from "vitest";
import type { ChatMessageView } from "@cs/shared";
import {
  MAX_ANSWER_CHARS,
  MAX_QUESTION_CHARS,
  answerOf,
  createExtractiveChatSummarizer,
  questionOf,
} from "../../src/llm/extractive-chat-summarizer.js";
import { splitChatSentences } from "../../src/llm/sentences.js";

const AT = "2026-03-01T09:00:00+07:00";
const customer = (text: string): ChatMessageView => ({ from: "customer", text, at: AT });
const agent = (text: string): ChatMessageView => ({ from: "agent", text, at: AT });

describe("splitChatSentences", () => {
  it("splits at line breaks, closing particles, punctuation and before notes", () => {
    expect(
      splitChatSentences("สวัสดีครับ ผม [ชื่อ] จากร้านครับ จะคิดผ่านระบบได้ไหมครับ (เลขบัตร [เลขบัตรประชาชน])\nป.ล. ขอบคุณครับ"),
    ).toEqual(["สวัสดีครับ", "ผม [ชื่อ] จากร้านครับ", "จะคิดผ่านระบบได้ไหมครับ", "(เลขบัตร [เลขบัตรประชาชน])", "ป.ล. ขอบคุณครับ"]);
  });
});

describe("questionOf", () => {
  it("keeps the question and drops the greeting, the self-introduction and every sentence with personal data", () => {
    // The shape of chat-0105 after redaction: before, the tax-id sentence lost only its placeholder
    // and left "ถ้าต้องออกใบกำกับภาษี ใช้เลขบัตร ได้เลย" in the shared question.
    const question = questionOf([
      customer(
        "สวัสดีครับ ผม [ชื่อ] ครับ ถ้าสั่งและจ่ายเงินวันอาทิตย์ ร้านจะส่งของวันไหนครับ (ชื่อผู้สั่ง นาย[ชื่อ] เบอร์ [เบอร์โทร]) " +
          "ถ้าต้องออกใบกำกับภาษี ใช้เลขบัตร [เลขบัตรประชาชน] ได้เลยครับ",
      ),
    ]);
    expect(question).toBe("ถ้าสั่งและจ่ายเงินวันอาทิตย์ ร้านจะส่งของวันไหน");
  });

  it("drops a reported-speech lead-in and a parenthetical note", () => {
    expect(
      questionOf([
        customer("สวัสดีค่ะ แม่ฝากถามมาว่าสั่งพรีออเดอร์แล้วยกเลิกได้ไหม ต้องรอกี่วันคะ (เบอร์แม่ [เบอร์โทร] ค่ะ)"),
      ]),
    ).toBe("สั่งพรีออเดอร์แล้วยกเลิกได้ไหม ต้องรอกี่วัน");
  });

  it("strips a chat header and gives a short question its context", () => {
    expect(
      questionOf([customer("(แชตหน้าเว็บ) คุณ[ชื่อ] อีเมล [อีเมล]: หาปุ่มยกเลิกคำสั่งซื้อในหน้าเว็บไม่เจอค่ะ ต้องกดตรงไหน")]),
    ).toBe("หาปุ่มยกเลิกคำสั่งซื้อในหน้าเว็บไม่เจอ ต้องกดตรงไหน");
  });

  it("drops a context sentence that holds personal data, even when the question is left short", () => {
    expect(questionOf([customer("แฟนผม คุณ[ชื่อ] บอกว่าหาปุ่มยกเลิกไม่เจอครับ ต้องกดตรงไหน")])).toBe("ต้องกดตรงไหน");
  });

  it("falls back to the first statement of the problem when nothing is asked", () => {
    expect(
      questionOf([customer("สวัสดีค่ะ (คุณ[ชื่อ] เบอร์ติดต่อ [เบอร์โทร]) กดชำระเงินด้วยบัตรแล้วหน้าจอค้าง ปุ่มเป็นสีเทาค่ะ")]),
    ).toBe("กดชำระเงินด้วยบัตรแล้วหน้าจอค้าง ปุ่มเป็นสีเทา");
  });

  it("skips a self-introduction when it falls back to the first statement", () => {
    expect(questionOf([customer("สวัสดีครับ ผม [ชื่อ] จากร้านสาขาสองครับ พนักงานเข้าแอปไม่ได้ตั้งแต่เช้าครับ")])).toBe(
      "พนักงานเข้าแอปไม่ได้ตั้งแต่เช้า",
    );
  });

  it("takes the question from the first message, not from a follow-up", () => {
    // The shape of chat-0021: the problem comes first, a side question follows later.
    expect(
      questionOf([
        customer("สวัสดีครับ ผม [ชื่อ] จากสยามขนส่งด่วนครับ พนักงานใช้ Android กดลงเวลาแล้วขึ้น E-104 ครับ ตำแหน่งในแอปค้างเป็นที่บ้าน"),
        agent("อาการนี้เกิดจากโหมดประหยัดแบตเตอรี่ค่ะ"),
        customer("ต้องขยายรัศมีด้วยไหมครับ"),
      ]),
    ).toBe("พนักงานใช้ Android กดลงเวลาแล้วขึ้น E-104 ตำแหน่งในแอปค้างเป็นที่บ้าน");
  });

  it("keeps the statement before a question as context", () => {
    expect(questionOf([customer("ลูกค้าเปิดสลิปแล้วภาษาไทยเพี้ยนครับ ไฟล์เสียหรือเปล่าครับ")])).toBe(
      "ลูกค้าเปิดสลิปแล้วภาษาไทยเพี้ยน ไฟล์เสียหรือเปล่า",
    );
  });

  it("caps a long question at a word boundary", () => {
    const long = `${"ข้อมูลประกอบคำถามยาวมาก ".repeat(20)}ทำได้ไหมครับ`;
    const question = questionOf([customer(long)]);
    expect(question.length).toBeLessThanOrEqual(MAX_QUESTION_CHARS);
    expect(question.endsWith(" ")).toBe(false);
    expect(long.startsWith(question)).toBe(true);
  });
});

describe("answerOf", () => {
  it("drops an answer sentence that holds personal data instead of leaving a hole in it", () => {
    expect(
      answerOf([
        agent("ร้านออกใบกำกับภาษีให้ได้ภายใน 3 วันทำการครับ ใบนี้จะออกในนามคุณ[ชื่อ] ตามเลข [เลขบัตรประชาชน] ครับ"),
      ]),
    ).toBe("ร้านออกใบกำกับภาษีให้ได้ภายใน 3 วันทำการครับ");
  });

  it("keeps the agent's substance and drops greetings, thanks, sign-offs and personal data", () => {
    const answer = answerOf([
      customer("ทำโอทีต้องขออนุมัติก่อนไหมคะ"),
      agent("CS: สวัสดีครับคุณ[ชื่อ] ต้องขออนุมัติก่อนทำโอทีครับ ถ้ายื่นหลังเวลาเริ่มจะขึ้น E-402 ครับ"),
      agent("ถ้าต้องการให้โทรกลับที่ [เบอร์โทร] แจ้งได้ครับ"),
      customer("ขอบคุณค่ะ"),
      agent("ยินดีให้บริการครับ มีอะไรสอบถามเพิ่มเติมทักมาได้เลยครับ\nทีมดูแลลูกค้า มะลิ HR"),
    ]);
    expect(answer).toBe("ต้องขออนุมัติก่อนทำโอทีครับ ถ้ายื่นหลังเวลาเริ่มจะขึ้น E-402 ครับ");
  });

  it("drops an email salutation line and a signature line", () => {
    expect(
      answerOf([
        agent("ฝ่ายบุคคล สยามขนส่งด่วน\n\nเวอร์ชัน 2.x ใช้งานได้ตามปกติครับ ยังไม่จำเป็นต้องอัปเดต\n\nทีมดูแลลูกค้า มะลิ HR"),
      ]),
    ).toBe("เวอร์ชัน 2.x ใช้งานได้ตามปกติครับ ยังไม่จำเป็นต้องอัปเดต");
    expect(
      questionOf([customer("ทีมดูแลลูกค้า มะลิ HR\n\nต้องบังคับให้อัปเดตไหมครับ\n\nฝ่ายบุคคล บริษัท สยามขนส่งด่วน จำกัด")]),
    ).toBe("ต้องบังคับให้อัปเดตไหม");
  });

  it("stops before the length cap at a sentence boundary", () => {
    const sentence = "รายละเอียดคำตอบที่ยาวพอสมควรสำหรับการทดสอบความยาวครับ";
    const answer = answerOf([agent(Array.from({ length: 30 }, () => sentence).join(" "))]);
    expect(answer.length).toBeLessThanOrEqual(MAX_ANSWER_CHARS);
    expect(answer.endsWith("ครับ")).toBe(true);
  });
});

describe("extractive chat summarizer", () => {
  it("returns the question and answer with no model cost", async () => {
    const summary = await createExtractiveChatSummarizer().summarize([
      customer("สวัสดีค่ะ พนักงานเปลี่ยนเบอร์ใหม่แล้วเข้าแอปไม่ได้ ต้องทำยังไงคะ"),
      agent("สวัสดีครับ ให้ผู้ดูแลแก้เบอร์โทรในหน้าข้อมูลพนักงาน แล้วกด \"ส่งรหัสเข้าแอปใหม่\" ครับ"),
    ]);
    expect(summary).toEqual({
      question: "พนักงานเปลี่ยนเบอร์ใหม่แล้วเข้าแอปไม่ได้ ต้องทำยังไง",
      answer: "ให้ผู้ดูแลแก้เบอร์โทรในหน้าข้อมูลพนักงาน แล้วกด \"ส่งรหัสเข้าแอปใหม่\" ครับ",
      model: "extractive",
      usage: { inputTokens: 0, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
    });
  });
});
