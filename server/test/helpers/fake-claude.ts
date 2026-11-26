import type Anthropic from "@anthropic-ai/sdk";
import type { ClaudeMessagesClient } from "../../src/llm/anthropic-client.js";

type BetaMessage = Anthropic.Beta.BetaMessage;

/** A ClaudeMessagesClient that returns queued answers (or throws queued errors) and records requests. */
export interface FakeClaude extends ClaudeMessagesClient {
  betaRequests: Anthropic.Beta.MessageCreateParamsNonStreaming[];
  requests: Anthropic.MessageCreateParamsNonStreaming[];
  queueBeta(response: BetaMessage | Error): void;
  queueMessage(response: Anthropic.Message | Error): void;
}

export function createFakeClaude(): FakeClaude {
  const queue: (BetaMessage | Error)[] = [];
  const betaRequests: Anthropic.Beta.MessageCreateParamsNonStreaming[] = [];
  const messageQueue: (Anthropic.Message | Error)[] = [];
  const requests: Anthropic.MessageCreateParamsNonStreaming[] = [];
  return {
    betaRequests,
    requests,
    queueBeta(response) {
      queue.push(response);
    },
    queueMessage(response) {
      messageQueue.push(response);
    },
    async createBetaMessage(params) {
      betaRequests.push(params);
      const next = queue.shift();
      if (!next) throw new Error("fake Claude: no response queued");
      if (next instanceof Error) throw next;
      return next;
    },
    async createMessage(params) {
      requests.push(params);
      const next = messageQueue.shift();
      if (!next) throw new Error("fake Claude: no message queued");
      if (next instanceof Error) throw next;
      return next;
    },
  };
}

/** A beta Messages API response carrying `output` as its JSON text block. */
export function betaMessage(
  output: unknown,
  options: { stopReason?: BetaMessage["stop_reason"]; model?: string; inputTokens?: number; outputTokens?: number } = {},
): BetaMessage {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: options.model ?? "claude-sonnet-5-5",
    content: output === null ? [] : [{ type: "text", text: JSON.stringify(output), citations: null }],
    stop_reason: options.stopReason ?? "end_turn",
    stop_sequence: null,
    usage: {
      input_tokens: options.inputTokens ?? 1000,
      output_tokens: options.outputTokens ?? 200,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
    },
  } as unknown as BetaMessage;
}
