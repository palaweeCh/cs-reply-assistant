import { describe, expect, it } from "vitest";
import type { AnswerService } from "../../src/answer/answer-service.js";
import { AppError } from "../../src/errors.js";
import type { EvalItem } from "../../src/eval/eval-file.js";
import { runEval } from "../../src/eval/eval-runner.js";
import type { SearchService } from "../../src/search/search-service.js";
import type { RetrievedChunk } from "../../src/search/search.types.js";

function chunk(sourceRef: string): RetrievedChunk {
  return { chunkId: sourceRef, documentId: sourceRef, sourceRef, sourceType: "manual", title: "t", orderId: null, content: "c", score: 1 };
}

const search: SearchService = { searchChunks: async () => [chunk("manual:a#one"), chunk("manual:b#two")] };

function answering(answer: string, status: "answered" | "not_found", verified = true): AnswerService {
  return {
    ask: async () => {
      throw new Error("not used");
    },
    warm: async () => {
      throw new Error("not used");
    },
    answerUncached: async () => ({
      status,
      answer,
      sources: status === "answered" ? [{ source_ref: "manual:a#one", source_type: "manual", title: "t", order_id: null, snippet: "s", quote: "q", verified }] : [],
      csNote: status === "not_found" ? "บันทึกสำหรับ CS" : null,
      model: "fake",
      usage: { inputTokens: 0, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
      costUsd: 0,
      refused: false,
      redactions: [],
    }),
  };
}

function item(overrides: Partial<EvalItem>): EvalItem {
  return {
    id: "q-1",
    order_id: null,
    question: "คำถาม",
    category: "manual",
    expect: "answer",
    must_include: [],
    must_not_include: [],
    relevant_sources: ["manual:a#one"],
    ...overrides,
  };
}

async function failureReasons(evalItem: EvalItem, answerService: AnswerService): Promise<string[]> {
  const run = await runEval(search, [evalItem], {
    mode: "hybrid",
    embedder: "e5-small",
    answerService,
    answerModelName: "fake",
    allowlist: [],
  });
  return run.items[0]?.failure_reasons ?? [];
}

function failing(error: Error): AnswerService {
  return {
    ask: async () => {
      throw error;
    },
    warm: async () => {
      throw error;
    },
    answerUncached: async () => {
      throw error;
    },
  };
}

describe("runEval storage of personal data and errors", () => {
  it("stores the redacted question and a redacted answer", async () => {
    const run = await runEval(search, [item({ question: "คุณสมชาย โทร 089-123-4567 ถามเรื่องลา" })], {
      mode: "hybrid",
      embedder: "e5-small",
      answerService: answering("ติดต่อคุณสมชาย 089-123-4567", "answered"),
      answerModelName: "fake",
      allowlist: [],
    });
    expect(run.items[0]?.question).toBe("คุณ[ชื่อ] โทร [เบอร์โทร] ถามเรื่องลา");
    expect(run.items[0]?.answer).toBe("ติดต่อคุณ[ชื่อ] [เบอร์โทร]");
  });

  it("redacts with the company allowlist, as the API does, so company contacts reach the search", async () => {
    const searchedTexts: string[] = [];
    const recordingSearch: SearchService = {
      searchChunks: async (query) => {
        searchedTexts.push(query.question);
        return [chunk("manual:a#one")];
      },
    };
    const run = await runEval(recordingSearch, [item({ question: "โทร 02-000-0100 ได้ถึงกี่โมง" })], {
      mode: "hybrid",
      embedder: "e5-small",
      answerService: null,
      answerModelName: null,
      allowlist: ["02-000-0100"],
    });
    expect(run.items[0]?.question).toBe("โทร 02-000-0100 ได้ถึงกี่โมง");
    expect(searchedTexts).toEqual(["โทร 02-000-0100 ได้ถึงกี่โมง"]);
  });

  it("stores an error code, never the error message", async () => {
    const appError = await failureReasons(item({}), failing(new AppError("LLM_UNAVAILABLE", "upstream said: secret detail")));
    expect(appError).toEqual(["answer_error: LLM_UNAVAILABLE"]);
    const plainError = await failureReasons(item({}), failing(new Error("connection to 10.0.0.5 refused")));
    expect(plainError).toEqual(["answer_error: INTERNAL_ERROR"]);
  });
});

describe("runEval failure codes", () => {
  it("reports missing facts by the group's first alternative and leaked values verbatim", async () => {
    const reasons = await failureReasons(
      item({ must_include: [["2 วัน", "สองวัน"], ["ใบรับรองแพทย์"]], must_not_include: ["3 วัน"] }),
      answering("ต้องมีใบรับรองแพทย์เมื่อลา 3 วันค่ะ", "answered", false),
    );
    expect(reasons).toEqual(["missing_fact: 2 วัน", "leaked_value: 3 วัน", "citation_unverified"]);
  });

  it("reports unexpected_not_found and expected_not_found", async () => {
    expect(await failureReasons(item({ must_include: [["x"]] }), answering("ไม่พบ", "not_found"))).toEqual([
      "unexpected_not_found",
      "missing_fact: x",
    ]);
    expect(await failureReasons(item({ expect: "not_found", relevant_sources: [] }), answering("ตอบค่ะ", "answered"))).toEqual([
      "expected_not_found",
    ]);
  });

  it.each([
    ["no_polite_particle", "ไปที่เมนู ตั้งค่า › การลา"],
    ["wrong_particle", "ไปที่เมนู ตั้งค่า › การลา ครับ"],
    ["source_marker", "ตามข้อมูลใน [S2] ต้องแนบใบรับรองแพทย์ค่ะ"],
    ["source_marker", "ตามฐานความรู้ ต้องแนบใบรับรองแพทย์ค่ะ"],
    ["internal_marker", "เรื่องนี้เป็นเคส P1 ค่ะ"],
    ["internal_marker", "ทางเราจะแจ้งใน Slack ค่ะ"],
    ["too_long", `${"ก".repeat(700)}ค่ะ`],
  ])("fails an answered item whose reply has %s, even when its facts pass", async (check, reply) => {
    const run = await runEval(search, [item({})], {
      mode: "hybrid",
      embedder: "e5-small",
      answerService: answering(reply, "answered"),
      answerModelName: "fake",
      allowlist: [],
    });
    expect(run.items[0]?.failure_reasons).toEqual([`reply_style: ${check}`]);
    expect(run.items[0]?.passed).toBe(false);
    expect(run.answer?.answer_accuracy).toBe(1);
    expect(run.answer?.reply_style_rate).toBe(0);
  });

  it("passes a customer-ready reply and never style-checks the not_found holding reply", async () => {
    const answered = await runEval(search, [item({})], {
      mode: "hybrid",
      embedder: "e5-small",
      answerService: answering("ผู้ดูแลระบบของออฟฟิศแก้ได้ที่เมนู ตั้งค่า › การลา ค่ะ ทีมบัญชีลูกค้าช่วยดูได้ค่ะ", "answered"),
      answerModelName: "fake",
      allowlist: [],
    });
    expect(answered.items[0]).toMatchObject({ passed: true, failure_reasons: [] });
    expect(answered.answer?.reply_style_rate).toBe(1);
    const notFound = await failureReasons(item({ expect: "not_found", relevant_sources: [] }), answering("ไม่พบ", "not_found"));
    expect(notFound).toEqual([]);
  });

  it("reports another order's number in the reply as a leaked value", async () => {
    const reasons = await failureReasons(
      item({ order_id: "BT2610-0001" }),
      answering("คำสั่งซื้อ BT2610-0001 ส่งแล้วค่ะ ส่วนคำสั่งซื้อ BT2610-0003 ได้รับแล้วค่ะ", "answered"),
    );
    expect(reasons).toEqual(["leaked_value: BT2610-0003"]);
  });

  it("reports relevant_not_retrieved when no relevant source is in the top 10", async () => {
    const reasons = await failureReasons(item({ relevant_sources: ["faq:elsewhere"] }), answering("ตอบค่ะ", "answered"));
    expect(reasons).toEqual(["relevant_not_retrieved"]);
  });
});
