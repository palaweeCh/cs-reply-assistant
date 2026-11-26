import { describe, expect, it } from "vitest";
import { REPLY_CLOSING, createExtractiveAnswerModel } from "../../src/llm/extractive-answer-model.js";
import { MAX_REPLY_CHARS, failedReplyChecks } from "../../src/llm/reply-style.js";
import { splitSentences } from "../../src/llm/sentences.js";

/** The customer reply the extractive model builds around quoted sentences. */
function reply(...sentences: string[]): string {
  return [...sentences, REPLY_CLOSING].join(" ");
}

const sources = [
  {
    id: "S1",
    sourceRef: "faq:faq-sick-leave",
    title: "สยามขนส่งด่วน › การลา",
    text: "สยามขนส่งด่วน › การลา\nลาป่วยได้ 30 วันต่อปี\nต้องแนบใบรับรองแพทย์เมื่อลาป่วยติดต่อกันเกิน 2 วัน",
  },
  {
    id: "S2",
    sourceRef: "manual:payroll#payslip-download",
    title: "คู่มือ › เงินเดือน › ดาวน์โหลดสลิปเงินเดือน",
    text: "คู่มือ › เงินเดือน › ดาวน์โหลดสลิปเงินเดือน\nไฟล์สลิปมีรหัสผ่านเป็นวันเดือนปีเกิดของพนักงานแบบ 8 หลัก",
  },
];

describe("extractive answer model", () => {
  const model = createExtractiveAnswerModel();

  it("answers with the best-matching source sentence quoted exactly", async () => {
    const result = await model.generate({ question: "ลาป่วยกี่วันต้องมีใบรับรองแพทย์", searchText: "ลาป่วยกี่วันต้องมีใบรับรองแพทย์", sources });
    expect(result).toEqual({
      status: "answered",
      answer: reply("ต้องแนบใบรับรองแพทย์เมื่อลาป่วยติดต่อกันเกิน 2 วัน"),
      citations: [{ sourceId: "S1", quote: "ต้องแนบใบรับรองแพทย์เมื่อลาป่วยติดต่อกันเกิน 2 วัน" }],
      model: "extractive",
      usage: { inputTokens: 0, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
      refused: false,
    });
  });

  it("returns not_found when no sentence covers half of the question", async () => {
    const result = await model.generate({ question: "ระบบรองรับการจ่ายเงินเดือนเป็นคริปโตไหม", searchText: "ระบบรองรับการจ่ายเงินเดือนเป็นคริปโตไหม", sources });
    expect(result.status).toBe("not_found");
    expect(result.citations).toEqual([]);
    expect(result.answer).toBe("");
  });

  it("returns not_found when a sentence shares only value words (ค่า, บาท) with the question", async () => {
    // The question is about dental treatment prices; the OT example shares only ค่า and บาท (2 of 3 tokens).
    const otExample = {
      id: "S1",
      sourceRef: "manual:overtime#ot-rates",
      title: "คู่มือ › โอที › อัตราค่าโอทีและการคำนวณ",
      text: "พนักงานเงินเดือน 15,000 บาท ค่าจ้างต่อชั่วโมงคือ 15,000 ÷ 30 ÷ 8 = 62.50 บาท",
    };
    const result = await model.generate({ question: "ค่าทำฟันกี่บาท", searchText: "ค่าทำฟันกี่บาท", sources: [otExample] });
    expect(result.status).toBe("not_found");
    expect(result.citations).toEqual([]);
  });

  it("returns not_found when a FAQ shares only value and question words with the question", async () => {
    // The withholding-tax FAQ asks "…เท่าไหร่" too; ค่า and เท่า are value words, ไหร่ is a stop word.
    const withholdingFaq = {
      id: "S1",
      sourceRef: "faq:faq-097",
      title: "หักภาษี ณ ที่จ่าย",
      text: "คำถาม: จ่ายค่าบริการแล้วหักภาษี ณ ที่จ่ายได้เท่าไหร่\nคำตอบ: หัก 3% จากยอดก่อนภาษีมูลค่าเพิ่ม เช่น ค่าบริการ 10,000 บาท",
    };
    const result = await model.generate({ question: "ค่ารักษาฟันเท่าไหร่คะ", searchText: "ค่ารักษาฟันเท่าไหร่คะ", sources: [withholdingFaq] });
    expect(result.status).toBe("not_found");
  });

  it("still answers a value question when the sentence shares its topic word", async () => {
    const result = await model.generate({ question: "ค่าโอทีวันละกี่บาท", searchText: "ค่าโอทีวันละกี่บาท", sources: [
      { id: "S1", sourceRef: "faq:faq-024", title: "ค่าโอที", text: "ค่าโอทีวันทำงานคิด 1.5 เท่าของค่าจ้างต่อชั่วโมง เป็นบาท" },
    ] });
    expect(result.status).toBe("answered");
  });

  it("returns not_found for a question with no searchable token", async () => {
    expect((await model.generate({ question: "ครับ", searchText: "ครับ", sources })).status).toBe("not_found");
  });

  it("never quotes the source title line", async () => {
    const result = await model.generate({ question: "ดาวน์โหลดสลิปเงินเดือน", searchText: "ดาวน์โหลดสลิปเงินเดือน", sources });
    expect(result.citations.map((citation) => citation.quote)).not.toContain(sources[1]?.title);
  });
});

describe("extractive answer model — customer reply", () => {
  const model = createExtractiveAnswerModel();

  it("wraps the quoted sentences in a polite reply a CS agent can send as is", async () => {
    const result = await model.generate({ question: "ลาป่วยกี่วันต้องมีใบรับรองแพทย์", searchText: "ลาป่วยกี่วันต้องมีใบรับรองแพทย์", sources });
    expect(result.answer).toBe(
      "ต้องแนบใบรับรองแพทย์เมื่อลาป่วยติดต่อกันเกิน 2 วัน หากยังติดปัญหาตรงไหน แจ้งกลับมาได้เลยนะคะ",
    );
    expect(failedReplyChecks(result.answer)).toEqual([]);
  });

  it("answers a chatty customer message as it answers the bare question", async () => {
    const message = "สวัสดีค่ะ รบกวนสอบถามหน่อยค่ะ พอดีอยากทราบว่าพนักงานลาป่วยกี่วันต้องมีใบรับรองแพทย์ ช่วยบอกหน่อยได้ไหมคะ";
    const result = await model.generate({ question: message, searchText: message, sources });
    expect(result.status).toBe("answered");
    expect(result.citations).toEqual([{ sourceId: "S1", quote: "ต้องแนบใบรับรองแพทย์เมื่อลาป่วยติดต่อกันเกิน 2 วัน" }]);
  });

  it("drops trailing sentences so the reply stays within the length limit", async () => {
    // No spaces, so each line stays one sentence; three of them do not fit in one reply.
    const long = (marker: string) => `ลาป่วยต้องมีใบรับรองแพทย์,${marker},${"ก".repeat(260)}`;
    const source = { id: "S1", sourceRef: "manual:leave#sick", title: "ลาป่วย", text: `ลาป่วย\n${long("ก")}\n${long("ข")}\n${long("ค")}` };
    const result = await model.generate({ question: "ลาป่วยต้องมีใบรับรองแพทย์", searchText: "ลาป่วยต้องมีใบรับรองแพทย์", sources: [source] });
    expect(result.answer.length).toBeLessThanOrEqual(MAX_REPLY_CHARS);
    expect(result.citations.length).toBeGreaterThanOrEqual(1);
    expect(result.citations.length).toBeLessThan(3);
  });

  it("puts a male agent's chat answer in the canonical ค่ะ / คะ voice, keeping the quote exact", async () => {
    const chat = {
      id: "S1",
      sourceRef: "chat:chat-0042",
      title: "ลาป่วยแล้วขึ้น E-202",
      text: "ลาป่วยแล้วขึ้น E-202\nคำถาม: ลาป่วยแล้วขึ้น E-202\nคำตอบ: E-202 แปลว่าคำขอนี้ต้องแนบใบรับรองแพทย์ครับ ผมแนะนำให้แนบไฟล์แล้วส่งใหม่นะครับ",
    };
    const result = await model.generate({ question: "ลาป่วยแล้วขึ้น E-202", searchText: "ลาป่วยแล้วขึ้น E-202", sources: [chat] });
    expect(result.answer).toBe(
      reply("E-202 แปลว่าคำขอนี้ต้องแนบใบรับรองแพทย์ค่ะ ทางร้านแนะนำให้แนบไฟล์แล้วส่งใหม่นะคะ"),
    );
    expect(failedReplyChecks(result.answer)).toEqual([]);
    expect(result.citations).toEqual([
      { sourceId: "S1", quote: "E-202 แปลว่าคำขอนี้ต้องแนบใบรับรองแพทย์ครับ ผมแนะนำให้แนบไฟล์แล้วส่งใหม่นะครับ" },
    ]);
  });

  it("never quotes a sentence meant for CS only", async () => {
    const source = {
      id: "S1",
      sourceRef: "manual:troubleshooting#escalation",
      title: "การส่งต่อ",
      text: "การส่งต่อ\nแอปเข้าไม่ได้ทั้งออฟฟิศ ให้ส่งต่อเป็นเคส P1 ใน Slack ช่อง #cs-tier2",
    };
    const result = await model.generate({ question: "แอปเข้าไม่ได้ทั้งออฟฟิศ", searchText: "แอปเข้าไม่ได้ทั้งออฟฟิศ", sources: [source] });
    expect(result.status).toBe("not_found");
  });
});

describe("splitSentences", () => {
  it("returns exact substrings, without list markers", () => {
    const text = "หัวข้อ\n- ข้อแรกของรายการ\n2. ข้อที่สอง\n\nย่อหน้า";
    const pieces = splitSentences(text);
    expect(pieces).toEqual(["หัวข้อ", "ข้อแรกของรายการ", "ข้อที่สอง", "ย่อหน้า"]);
    for (const piece of pieces) expect(text).toContain(piece);
  });

  it("cuts long lines at spaces into exact substrings", () => {
    const line = Array.from({ length: 30 }, (_, index) => `วลีที่${index}ยาวพอสมควร`).join(" ");
    const pieces = splitSentences(line);
    expect(pieces.length).toBeGreaterThan(1);
    for (const piece of pieces) {
      expect(line).toContain(piece);
      expect(piece.length).toBeLessThanOrEqual(220);
    }
  });
});

describe("extractive answer model — source preference", () => {
  it("does not mix a contradicting value from another source into the answer", async () => {
    const result = await createExtractiveAnswerModel().generate({
      question: "ลาป่วยกี่วันต้องมีใบรับรองแพทย์",
      searchText: "ลาป่วยกี่วันต้องมีใบรับรองแพทย์",
      sources: [
        ...sources.slice(0, 1),
        {
          id: "S2",
          sourceRef: "manual:leave#sick-leave",
          title: "คู่มือ › การลา › ลาป่วย",
          text: "คู่มือ › การลา › ลาป่วย\nค่าเริ่มต้นคือต้องแนบใบรับรองแพทย์เมื่อลาป่วยติดต่อกันเกิน 3 วัน",
        },
      ],
    });
    expect(result.answer).toBe(reply("ต้องแนบใบรับรองแพทย์เมื่อลาป่วยติดต่อกันเกิน 2 วัน"));
    expect(result.citations).toEqual([{ sourceId: "S1", quote: "ต้องแนบใบรับรองแพทย์เมื่อลาป่วยติดต่อกันเกิน 2 วัน" }]);
  });
});

describe("extractive answer model — Q&A documents", () => {
  it("answers with the answer line of a matching FAQ, never its question line", async () => {
    const result = await createExtractiveAnswerModel().generate({
      question: "ผู้ดูแลลืมรหัสผ่านเข้าเว็บต้องทำอย่างไร",
      searchText: "ผู้ดูแลลืมรหัสผ่านเข้าเว็บต้องทำอย่างไร",
      sources: [
        {
          id: "S1",
          sourceRef: "faq:faq-001",
          title: "คำถามที่พบบ่อย › ผู้ดูแลลืมรหัสผ่านเข้าเว็บมะลิ HR ต้องทำอย่างไร",
          text:
            "คำถามที่พบบ่อย › ผู้ดูแลลืมรหัสผ่านเข้าเว็บมะลิ HR ต้องทำอย่างไร\n" +
            "คำถาม: ผู้ดูแลลืมรหัสผ่านเข้าเว็บมะลิ HR ต้องทำอย่างไร\n" +
            "คำตอบ: กด \"ลืมรหัสผ่าน\" ที่หน้าเข้าสู่ระบบ ระบบจะส่งลิงก์ไปที่อีเมล",
        },
      ],
    });
    expect(result.answer).toBe(reply("กด \"ลืมรหัสผ่าน\" ที่หน้าเข้าสู่ระบบ ระบบจะส่งลิงก์ไปที่อีเมล"));
    expect(result.citations).toEqual([{ sourceId: "S1", quote: "กด \"ลืมรหัสผ่าน\" ที่หน้าเข้าสู่ระบบ ระบบจะส่งลิงก์ไปที่อีเมล" }]);
  });
});

describe("extractive answer model — order facts over shared policies", () => {
  const order = {
    id: "S1",
    sourceRef: "order:BT2610-0001#shipping",
    title: "คำสั่งซื้อ BT2610-0001 › การจัดส่ง",
    text: "คำสั่งซื้อ BT2610-0001 › การจัดส่ง\nจังหวัดปลายทาง: เชียงใหม่\nค่าจัดส่ง: ส่งฟรี (0 บาท)",
  };
  const faq = {
    id: "S2",
    sourceRef: "faq:faq-004",
    title: "คำถามที่พบบ่อย › ค่าจัดส่งแบบส่งธรรมดากี่บาท",
    text:
      "คำถามที่พบบ่อย › ค่าจัดส่งแบบส่งธรรมดากี่บาท\nคำถาม: ค่าจัดส่งแบบส่งธรรมดากี่บาท\n" +
      "คำตอบ: ค่าจัดส่งแบบส่งธรรมดาคือ 40 บาทต่อคำสั่งซื้อ และส่งฟรีเมื่อซื้อครบ 500 บาท",
  };

  it("prefers the order's own line, matched through its section title, over a shared policy", async () => {
    const question = "ลูกค้าถามว่าค่าจัดส่งของคำสั่งซื้อนี้กี่บาท";
    const result = await createExtractiveAnswerModel().generate({ question, searchText: question, sources: [faq, order] });
    expect(result.citations).toEqual([{ sourceId: "S1", quote: "ค่าจัดส่ง: ส่งฟรี (0 บาท)" }]);
    expect(result.answer).not.toContain("40 บาท");
  });

  it("still answers from a shared source when no order line is close", async () => {
    const question = "ซื้อครบเท่าไรถึงส่งฟรี";
    const result = await createExtractiveAnswerModel().generate({ question, searchText: question, sources: [order, faq] });
    expect(result.citations.map((citation) => citation.sourceId)).toEqual(["S2"]);
  });
});

describe("extractive answer model — sizes and codes", () => {
  // The chat answer shares เสื้อ and ขนาด with "มีเสื้อขนาด L มั้ย"; the size chart says ไซซ์, and only it names L.
  const sizeSources = [
    {
      id: "S1",
      sourceRef: "chat:chat-0091",
      title: "ถาม-ตอบจากแชตเก่า › เสื้อเชิ้ตลินินแขนยาวไซซ์ M รอบอกกับความยาวเท่าไหร่",
      text:
        "ถาม-ตอบจากแชตเก่า › เสื้อเชิ้ตลินินแขนยาวไซซ์ M รอบอกกับความยาวเท่าไหร่\n" +
        "คำถาม: เสื้อเชิ้ตลินินแขนยาวไซซ์ M รอบอกกับความยาวเท่าไหร่\n" +
        "คำตอบ: เสื้อเชิ้ตลินินแขนยาวไซซ์ M รอบอก 42 นิ้ว ตารางไซซ์ในหน้าสินค้าเป็นขนาดของตัวเสื้อ",
    },
    {
      id: "S2",
      sourceRef: "product:p-082",
      title: "สินค้า › เสื้อผ้า › เสื้อเชิ้ตลินินแขนยาว",
      text: "สินค้า › เสื้อผ้า › เสื้อเชิ้ตลินินแขนยาว\nไซซ์ (รอบอก/ความยาว นิ้ว): S 40/28, M 42/29, L 44/30, XL 46/31",
    },
  ];
  const sizeChartLine = "ไซซ์ (รอบอก/ความยาว นิ้ว): S 40/28, M 42/29, L 44/30, XL 46/31";
  // The seeded knowledge's counts: 581 documents; สูท is in none, and no one-letter word is ever indexed.
  const seededStatistics = {
    documentCount: 581,
    documentFrequency: new Map([["เสื้อ", 22], ["ขนาด", 53], ["ไซซ์", 44]]),
  };
  const withStatistics = createExtractiveAnswerModel({ termStatistics: async () => seededStatistics });

  it("answers a one-letter size with the line that names it, not a sentence about other sizes", async () => {
    const question = "มีเสื้อขนาด L มั้ย";
    for (const model of [createExtractiveAnswerModel(), withStatistics]) {
      const result = await model.generate({ question, searchText: question, sources: sizeSources });
      expect(result.answer).toBe(reply(sizeChartLine));
      expect(result.citations).toEqual([{ sourceId: "S2", quote: sizeChartLine }]);
    }
  });

  it("returns not_found for a size of a product the shop does not sell", async () => {
    const question = "มีเสื้อสูทไซซ์ L ไหม";
    const result = await withStatistics.generate({ question, searchText: question, sources: sizeSources });
    expect(result.status).toBe("not_found");
    expect(result.citations).toEqual([]);
  });
});
