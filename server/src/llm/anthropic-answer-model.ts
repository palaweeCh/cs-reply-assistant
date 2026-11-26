import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import {
  ANSWER_MODEL,
  SERVER_SIDE_FALLBACK_BETA,
  firstText,
  toLlmError,
  tokenUsageOf,
  type ClaudeMessagesClient,
} from "./anthropic-client.js";
import { BilledModelError, type AnswerModel, type GeneratedAnswer } from "./llm.types.js";
import { answerSystemPrompt, buildAnswerUserMessage } from "./prompts.js";

// Covers adaptive thinking and the JSON answer; Thai text uses many tokens, so leave room.
const ANSWER_MAX_TOKENS = 2000;
export const MAX_CITATIONS = 5;
export const MAX_QUOTE_CHARS = 200;

/** What the model is asked for. The API treats the size limits as guidance, not as a hard rule. */
export const AnswerOutputSchema = z.object({
  status: z.enum(["answered", "not_found"]),
  answer: z.string().describe("The reply the CS agent sends to the shopper as is; empty when not_found"),
  citations: z
    .array(z.object({ source_id: z.string(), quote: z.string().max(MAX_QUOTE_CHARS) }))
    .max(MAX_CITATIONS),
});

/** What is accepted back: the same shape without the size limits, which are applied after parsing. */
const LenientAnswerOutputSchema = z.object({
  status: z.enum(["answered", "not_found"]),
  answer: z.string(),
  citations: z.array(z.object({ source_id: z.string(), quote: z.string() })),
});

/**
 * Claude Sonnet 5.5 with structured output. Opts into server-side fallback on refusal; a refusal
 * that survives the fallback chain becomes a not_found answer (flagged `refused`, never cached).
 */
export function createAnthropicAnswerModel(client: ClaudeMessagesClient, shopName: string): AnswerModel {
  const systemPrompt = answerSystemPrompt(shopName);
  return {
    name: ANSWER_MODEL,
    async generate(input): Promise<GeneratedAnswer> {
      let response;
      try {
        response = await client.createBetaMessage({
          model: ANSWER_MODEL,
          max_tokens: ANSWER_MAX_TOKENS,
          betas: [SERVER_SIDE_FALLBACK_BETA],
          fallbacks: "default",
          system: [{ type: "text", text: systemPrompt, cache_control: { type: "ephemeral" } }],
          messages: [{ role: "user", content: buildAnswerUserMessage(input) }],
          output_config: { effort: "low", format: betaZodOutputFormat(AnswerOutputSchema) },
        });
      } catch (error) {
        throw toLlmError(error);
      }
      const usage = tokenUsageOf(response.usage);
      if (response.stop_reason === "refusal") {
        return { status: "not_found", answer: "", citations: [], model: response.model, usage, refused: true };
      }
      const output = parseAnswerOutput(firstText(response.content));
      if (!output) {
        throw new BilledModelError(
          response.model,
          usage,
          new Error(`unparseable answer output (stop_reason ${response.stop_reason})`),
        );
      }
      return {
        status: output.status,
        answer: output.answer,
        citations: output.citations.slice(0, MAX_CITATIONS).map((citation) => ({
          sourceId: citation.source_id,
          // An over-long quote is not a quote; the source stays listed, unverified.
          quote: citation.quote.length > MAX_QUOTE_CHARS ? "" : citation.quote,
        })),
        model: response.model,
        usage,
        refused: false,
      };
    },
  };
}

function parseAnswerOutput(text: string | null): z.infer<typeof LenientAnswerOutputSchema> | null {
  if (text === null) return null;
  try {
    const parsed = LenientAnswerOutputSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
