import type { EvalItemResult, EvalRunDetail } from "@cs/shared";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "../../../test/utils";
import { createMockApi } from "../../api/mock/mockApi";

const item = (overrides: Partial<EvalItemResult> & Pick<EvalItemResult, "question_id" | "question" | "category">): EvalItemResult => ({
  order_id: null,
  expected: "answered",
  got: "answered",
  retrieved: ["manual:shipping#delivery-time", "faq:faq-141"],
  relevant: ["manual:shipping#delivery-time"],
  first_relevant_rank: 1,
  passed: true,
  answer: "ok",
  failure_reasons: [],
  ...overrides,
});

const RUN: EvalRunDetail = {
  id: "run-test",
  label: "hybrid · bge-m3 · claude-sonnet-5-5",
  embedder: "bge-m3",
  search_mode: "hybrid",
  answer_model: "claude-sonnet-5-5",
  question_count: 5,
  retrieval: { recall_at_5: 0.75, recall_at_10: 1, mrr: 0.6 },
  answer: {
    answer_accuracy: 0.667,
    not_found_accuracy: 1,
    false_not_found_rate: 0.333,
    leakage_rate: 0,
    citation_verified_rate: 1,
    reply_style_rate: 0.5,
  },
  duration_ms: 61_000,
  created_at: "2026-10-26T07:30:00Z",
  items: [
    item({ question_id: "q-001", question: "สั่งวันนี้จะได้ของกี่วันคะ", category: "policy" }),
    item({ question_id: "q-002", question: "ของจะถึงเมื่อไหร่คะ", category: "order_specific", order_id: "BT2610-0142" }),
    item({
      question_id: "q-003",
      question: "ขอเลขพัสดุหน่อยค่ะ",
      category: "order_specific",
      order_id: "BT2610-0142",
      got: "not_found",
      retrieved: ["faq:faq-002", "manual:shipping#tracking", "faq:faq-003", "faq:faq-004", "faq:faq-005", "manual:shipping#carriers-fees", "order:BT2610-0142#shipping"],
      relevant: ["order:BT2610-0142#shipping"],
      first_relevant_rank: 7,
      passed: false,
      failure_reasons: ["unexpected_not_found", "relevant_not_retrieved: order:BT2610-0142#shipping"],
    }),
    item({ question_id: "q-004", question: "มีเครื่องซักผ้าขายไหมคะ", category: "not_found", expected: "not_found", got: "not_found", relevant: [], first_relevant_rank: null }),
    item({
      question_id: "q-005",
      question: "ขอใบกำกับภาษีย้อนหลังได้ไหมคะ",
      category: "policy",
      passed: false,
      failure_reasons: ["reply_style: internal_marker", "reply_style: wrong_particle"],
    }),
  ],
};

function rows() {
  return screen.getAllByTestId("eval-row");
}

describe("Eval run page", () => {
  it("filters the per-question table by result and category", async () => {
    const api = createMockApi({ delayMs: 0, askDelayMs: 0 });
    api.getEvalRun = async (id) => {
      if (id !== RUN.id) throw new Error(`unexpected run ${id}`);
      return RUN;
    };
    const { user } = renderApp("/admin/eval/run-test", api);

    expect(await screen.findByRole("heading", { name: RUN.label })).toBeInTheDocument();
    expect(rows()).toHaveLength(5);

    const tabs = screen.getByRole("tablist", { name: "ผลลัพธ์" });
    expect(within(tabs).getByRole("tab", { name: "ทั้งหมด (5)" })).toHaveAttribute("aria-selected", "true");
    expect(within(tabs).getByRole("tab", { name: "ผ่าน (3)" })).toBeInTheDocument();

    await user.click(within(tabs).getByRole("tab", { name: "ไม่ผ่าน (2)" }));
    expect(rows()).toHaveLength(2);
    const [failed, styleFailed] = rows() as [HTMLElement, HTMLElement];
    expect(within(styleFailed).getByText("คำตอบยังไม่พร้อมส่งลูกค้า: มีข้อมูลภายใน เช่น Slack หรือรหัสความเร่งด่วน")).toBeInTheDocument();
    expect(within(styleFailed).getByText("คำตอบยังไม่พร้อมส่งลูกค้า: ใช้คำลงท้ายไม่ตรงรูปแบบ (ต้องเป็น ค่ะ/คะ)")).toBeInTheDocument();
    expect(within(styleFailed).getByText("นโยบายร้าน · ไม่ระบุคำสั่งซื้อ")).toBeInTheDocument();
    expect(within(failed).getByText("ขอเลขพัสดุหน่อยค่ะ")).toBeInTheDocument();
    expect(within(failed).getByText("ตอบว่าไม่พบข้อมูล ทั้งที่ฐานความรู้มีคำตอบ")).toBeInTheDocument();
    expect(within(failed).getByText("ค้นไม่เจอแหล่งข้อมูลที่ถูกต้องในอันดับต้น: order:BT2610-0142#shipping")).toBeInTheDocument();
    expect(within(failed).getByText("ตอบได้ → ไม่พบข้อมูล")).toBeInTheDocument();
    expect(within(failed).getByText("7")).toBeInTheDocument();
    expect(within(failed).getByText("(อันดับ 7)")).toBeInTheDocument();
    expect(within(failed).getByText("เฉพาะคำสั่งซื้อ · BT2610-0142")).toBeInTheDocument();

    await user.click(within(tabs).getByRole("tab", { name: "ผ่าน (3)" }));
    expect(rows().map((r) => within(r).getByText(/^q-\d+$/).textContent)).toEqual(["q-001", "q-002", "q-004"]);

    await user.selectOptions(screen.getByRole("combobox", { name: "หมวดคำถาม" }), "order_specific");
    expect(within(tabs).getByRole("tab", { name: "ผ่าน (1)" })).toBeInTheDocument();
    expect(rows()).toHaveLength(1);
    expect(within(rows()[0]!).getByText("ของจะถึงเมื่อไหร่คะ")).toBeInTheDocument();

    await user.click(within(tabs).getByRole("tab", { name: "ทั้งหมด (2)" }));
    expect(rows()).toHaveLength(2);
  });

  it("shows the run's metrics", async () => {
    const api = createMockApi({ delayMs: 0, askDelayMs: 0 });
    api.getEvalRun = async () => RUN;
    renderApp("/admin/eval/run-test", api);

    await screen.findByRole("heading", { name: RUN.label });
    expect(screen.getByText("75.0%")).toBeInTheDocument();
    expect(screen.getByText("0.600")).toBeInTheDocument();
    expect(screen.getByText("66.7%")).toBeInTheDocument();
    expect(screen.getByText("พร้อมส่งลูกค้า").parentElement).toHaveTextContent("50.0%");
  });
});

describe("Eval run page, run recorded before the reply-style check", () => {
  it("shows — for a null reply_style_rate", async () => {
    const api = createMockApi({ delayMs: 0, askDelayMs: 0 });
    api.getEvalRun = async () => ({ ...RUN, answer: { ...RUN.answer!, reply_style_rate: null } });
    renderApp("/admin/eval/run-test", api);

    await screen.findByRole("heading", { name: RUN.label });
    const tile = screen.getByText("พร้อมส่งลูกค้า").parentElement!;
    expect(tile).toHaveTextContent("—");
    expect(tile).toHaveTextContent("รอบนี้ยังไม่ได้วัดค่านี้");
  });
});
