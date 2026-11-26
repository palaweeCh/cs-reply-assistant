import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { SUMMARY_MODEL, firstText, toLlmError, tokenUsageOf, type ClaudeMessagesClient } from "./anthropic-client.js";
import type { ChatSummarizer, QaSummary } from "./llm.types.js";
import { SUMMARY_SYSTEM_PROMPT, buildSummaryUserMessage } from "./prompts.js";

const SUMMARY_MAX_TOKENS = 1500;

const SummaryOutputSchema = z.object({ question: z.string().min(1), answer: z.string().min(1) });

/**
 * Claude Haiku 5.5 summarizer (no server-side fallback exists for Haiku). On a refusal or an
 * unusable output it returns the `fallback` summarizer's result so the import never stalls.
 */
export function createAnthropicChatSummarizer(client: ClaudeMessagesClient, fallback: ChatSummarizer): ChatSummarizer {
  return {
    name: SUMMARY_MODEL,
    async summarize(transcript): Promise<QaSummary> {
      let response;
      try {
        response = await client.createMessage({
          model: SUMMARY_MODEL,
          max_tokens: SUMMARY_MAX_TOKENS,
          system: SUMMARY_SYSTEM_PROMPT,
          messages: [{ role: "user", content: buildSummaryUserMessage(transcript) }],
          output_config: { effort: "low", format: zodOutputFormat(SummaryOutputSchema) },
        });
      } catch (error) {
        throw toLlmError(error);
      }
      const usage = tokenUsageOf(response.usage);
      const output = response.stop_reason === "refusal" ? null : parseSummaryOutput(firstText(response.content));
      // The fallback wrote the text, but this call was still billed at the served model's price.
      if (!output) return { ...(await fallback.summarize(transcript)), model: response.model, usage };
      return { question: output.question, answer: output.answer, model: response.model, usage };
    },
  };
}

function parseSummaryOutput(text: string | null): z.infer<typeof SummaryOutputSchema> | null {
  if (text === null) return null;
  try {
    const parsed = SummaryOutputSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
