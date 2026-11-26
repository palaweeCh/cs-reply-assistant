import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { createAnthropicChatSummarizer } from "../../src/llm/anthropic-chat-summarizer.js";
import { createExtractiveChatSummarizer } from "../../src/llm/extractive-chat-summarizer.js";
import { costUsd } from "../../src/usage/cost.js";
import { createFakeClaude } from "../helpers/fake-claude.js";

const TRANSCRIPT = [
  { from: "customer" as const, text: "ปิดงวดเงินเดือนไปแล้วแก้ยอดได้ไหมคะ", at: "2026-04-01T16:00:00+07:00" },
  { from: "agent" as const, text: "หลังปิดงวดแล้วแก้ไม่ได้ค่ะ ให้ทำรายการปรับปรุงในงวดถัดไปค่ะ", at: "2026-04-01T16:05:00+07:00" },
];

function haikuMessage(output: unknown, stopReason: Anthropic.Message["stop_reason"] = "end_turn"): Anthropic.Message {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    content: output === null ? [] : [{ type: "text", text: JSON.stringify(output), citations: null }],
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 800, output_tokens: 120, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
  } as unknown as Anthropic.Message;
}

describe("Claude Haiku chat summarizer (fake client)", () => {
  it("sends one Haiku 5.5 request without fallbacks and returns the structured Q&A", async () => {
    const claude = createFakeClaude();
    claude.queueMessage(haikuMessage({ question: "ปิดงวดเงินเดือนแล้วแก้ยอดได้ไหม", answer: "แก้ไม่ได้ ให้ทำรายการปรับปรุงในงวดถัดไป" }));
    const summary = await createAnthropicChatSummarizer(claude, createExtractiveChatSummarizer()).summarize(TRANSCRIPT);

    expect(summary).toEqual({
      question: "ปิดงวดเงินเดือนแล้วแก้ยอดได้ไหม",
      answer: "แก้ไม่ได้ ให้ทำรายการปรับปรุงในงวดถัดไป",
      model: "claude-haiku-5-5",
      usage: { inputTokens: 800, outputTokens: 120, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
    });
    const params = claude.requests[0]!;
    expect(params).toMatchObject({ model: "claude-haiku-5-5", max_tokens: 1500, output_config: { effort: "low", format: { type: "json_schema" } } });
    expect(params).not.toHaveProperty("fallbacks");
    expect(params).not.toHaveProperty("temperature");
    expect(params.messages[0]?.content).toBe(
      "<conversation>\nลูกค้า: ปิดงวดเงินเดือนไปแล้วแก้ยอดได้ไหมคะ\nแอดมินร้าน: หลังปิดงวดแล้วแก้ไม่ได้ค่ะ ให้ทำรายการปรับปรุงในงวดถัดไปค่ะ\n</conversation>",
    );
  });

  it("falls back to the extractive summary on a refusal, keeping the billed usage and model", async () => {
    const claude = createFakeClaude();
    claude.queueMessage(haikuMessage(null, "refusal"));
    const summary = await createAnthropicChatSummarizer(claude, createExtractiveChatSummarizer()).summarize(TRANSCRIPT);

    expect(summary).toMatchObject({
      question: "ปิดงวดเงินเดือนไปแล้วแก้ยอดได้ไหม",
      answer: "หลังปิดงวดแล้วแก้ไม่ได้ค่ะ ให้ทำรายการปรับปรุงในงวดถัดไปค่ะ",
      model: "claude-haiku-5-5",
      usage: { inputTokens: 800, outputTokens: 120, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
    });
    // 800 × $0.10 + 120 × $0.50 per million tokens: the refused call is still paid for
    expect(costUsd(summary.usage, summary.model)).toBe(0.00014);
  });
});
