import { describe, expect, it } from "vitest";
import type { EvalItemResult } from "@cs/shared";
import {
  answerMetrics,
  firstRelevantRank,
  leakedStrings,
  missingGroups,
  otherOrderNumbers,
  recallAtK,
  retrievableRefs,
  retrievalMetrics,
} from "../../src/eval/metrics.js";

function item(overrides: Partial<EvalItemResult>): EvalItemResult {
  return {
    question_id: "q",
    question: "?",
    order_id: null,
    category: "manual",
    expected: "answered",
    got: null,
    retrieved: [],
    relevant: [],
    first_relevant_rank: null,
    passed: true,
    answer: null,
    failure_reasons: [],
    ...overrides,
  };
}

describe("retrieval metrics", () => {
  it("computes recall@k and the first relevant rank", () => {
    const retrieved = ["a", "b", "c", "d", "e", "f"];
    expect(recallAtK(retrieved, ["b", "f"], 5)).toBe(0.5);
    expect(recallAtK(retrieved, ["b", "f"], 10)).toBe(1);
    expect(firstRelevantRank(retrieved, ["f", "c"])).toBe(3);
    expect(firstRelevantRank(retrieved, ["z"])).toBeNull();
  });

  it("scores only non-order relevant refs and skips items whose refs are all order sections", () => {
    const metrics = retrievalMetrics([
      item({ retrieved: ["manual:a#x"], relevant: ["order:BT2610-0001#shipping", "manual:a#x"], first_relevant_rank: 1 }),
      item({ retrieved: ["manual:b#y"], relevant: ["order:BT2610-0001#payment"], first_relevant_rank: null }),
    ]);
    expect(metrics).toEqual({ recall_at_5: 1, recall_at_10: 1, mrr: 1 });
    expect(retrievableRefs(["order:BT2610-0001#items", "faq:faq-1", "product:p-001", "chat:chat-1"])).toEqual([
      "faq:faq-1",
      "product:p-001",
      "chat:chat-1",
    ]);
  });

  it("averages over items with relevant sources only", () => {
    const metrics = retrievalMetrics([
      item({ retrieved: ["a", "b"], relevant: ["a"], first_relevant_rank: 1 }),
      item({ retrieved: ["x", "y", "z", "w", "v", "b"], relevant: ["b"], first_relevant_rank: 6 }),
      item({ retrieved: ["x"], relevant: [], first_relevant_rank: null }),
    ]);
    expect(metrics).toEqual({ recall_at_5: 0.5, recall_at_10: 1, mrr: 0.5833 });
  });
});

describe("answer matching", () => {
  it("matches must_include groups ignoring whitespace and case", () => {
    expect(missingGroups("ต้องแนบใบรับรองแพทย์เมื่อเกิน 2วัน ใน App", [["2 วัน", "สองวัน"], ["app"]])).toEqual([]);
    expect(missingGroups("เกิน 3 วัน", [["2 วัน", "สองวัน"]])).toEqual([["2 วัน", "สองวัน"]]);
  });

  it("finds order numbers other than the chosen order's", () => {
    const reply = "คำสั่งซื้อ BT2610-0001 ส่งแล้วค่ะ ส่วน BT2610-0003 และ BT2610-0003 ได้รับแล้วค่ะ";
    expect(otherOrderNumbers(reply, "BT2610-0001")).toEqual(["BT2610-0003"]);
    expect(otherOrderNumbers(reply, null)).toEqual(["BT2610-0001", "BT2610-0003"]);
    expect(otherOrderNumbers("ส่งแล้วค่ะ เลขพัสดุ SW123456789TH", "BT2610-0001")).toEqual([]);
  });

  it("finds leaked forbidden strings", () => {
    expect(leakedStrings("ปิดรับเวลา 16:00 น.", ["16:00", "17:00"])).toEqual(["16:00"]);
  });

  it("computes the answer metrics", () => {
    const passing = { mustIncludeMatched: true, leaked: false, allCitationsVerified: true, replyStylePassed: true };
    const metrics = answerMetrics([
      { ...passing, result: item({ expected: "answered", got: "answered" }) },
      { ...passing, result: item({ expected: "answered", got: "not_found" }), mustIncludeMatched: false },
      // A not_found holding reply is never style-checked, so it does not count toward reply_style_rate.
      { ...passing, result: item({ expected: "not_found", got: "not_found" }), replyStylePassed: false },
      { ...passing, result: item({ expected: "not_found", got: "answered" }), leaked: true, allCitationsVerified: false, replyStylePassed: false },
    ]);
    expect(metrics).toEqual({
      answer_accuracy: 0.5,
      not_found_accuracy: 0.5,
      false_not_found_rate: 0.5,
      leakage_rate: 0.25,
      citation_verified_rate: 0.5,
      reply_style_rate: 0.5,
    });
  });
});
