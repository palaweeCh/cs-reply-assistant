import type { ChatMessageView, RedactionSummary } from "@cs/shared";
import type { Pool } from "../db/pool.js";
import { withTransaction } from "../db/transaction.js";
import type { ChatSummarizer } from "../llm/llm.types.js";
import { mergeSummaries, namePartsOf, redact, type RedactionResult } from "../pii/redact.js";
import { costUsd } from "../usage/cost.js";
import type { ChatFileEntry } from "./chat-file.js";
import { insertCandidateIfAbsent } from "./candidate-repository.js";
import { insertChatIfAbsent, listChatIds } from "./chat-repository.js";

export interface RedactedChat {
  transcript: ChatMessageView[];
  redactions: RedactionSummary[];
  /** Per-message redaction detail, in message order (used to measure the redactor). */
  results: RedactionResult[];
}

export interface ChatImportResult {
  total: number;
  imported: number;
  alreadyImported: number;
  summaryCostUsd: number;
}

/**
 * Redacts every message of a chat in memory. The customer's own name parts are redacted wherever
 * they appear, a name found in any message is redacted in all of them, and `allowlist` values (the
 * shop's own contacts and names) are kept.
 */
export function redactChat(chat: ChatFileEntry, allowlist: string[]): RedactedChat {
  const knownNames = namePartsOf(chat.customer.name);
  // Two passes: a name found in one message is also redacted where another message mentions it.
  const firstPass = chat.messages.map((message) => redact(message.text, { knownNames, allowlist }));
  const relatedNames = [...new Set(firstPass.flatMap((result) => result.names))];
  const results = chat.messages.map((message) => redact(message.text, { knownNames, relatedNames, allowlist }));
  return {
    transcript: chat.messages.map((message, index) => ({
      from: message.from,
      text: results[index]?.text ?? "",
      at: message.at,
    })),
    redactions: mergeSummaries(results.map((result) => result.summary)),
    results,
  };
}

/**
 * Imports chats: redact → store the redacted transcript → summarize into one pending Q&A
 * candidate. Chats already imported are skipped, so re-running changes nothing.
 */
export async function importChats(
  pool: Pool,
  summarizer: ChatSummarizer,
  chats: ChatFileEntry[],
  allowlist: string[],
): Promise<ChatImportResult> {
  const existing = await listChatIds(pool);
  const result: ChatImportResult = { total: chats.length, imported: 0, alreadyImported: 0, summaryCostUsd: 0 };

  for (const chat of chats) {
    if (existing.has(chat.id)) {
      result.alreadyImported += 1;
      continue;
    }
    const redacted = redactChat(chat, allowlist);
    const summary = await summarizer.summarize(redacted.transcript);
    result.summaryCostUsd += costUsd(summary.usage, summary.model, summarizer.name);
    await withTransaction(pool, async (transaction) => {
      await insertChatIfAbsent(transaction, {
        id: chat.id,
        channel: chat.channel,
        startedAt: chat.started_at,
        transcript: redacted.transcript,
        redactions: redacted.redactions,
      });
      await insertCandidateIfAbsent(transaction, {
        chatId: chat.id,
        channel: chat.channel,
        question: summary.question,
        answer: summary.answer,
      });
    });
    result.imported += 1;
  }
  return result;
}
