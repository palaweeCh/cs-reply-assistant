import type { ChatMessageView, RedactionSummary, SalesChannel } from "@cs/shared";
import type { Queryable } from "../db/pool.js";

/** A chat as stored: the transcript is already redacted. */
export interface StoredChat {
  id: string;
  channel: SalesChannel;
  startedAt: string;
  transcript: ChatMessageView[];
  redactions: RedactionSummary[];
}

/** Stores a redacted chat; an existing chat id is left untouched (import is idempotent). Returns true if inserted. */
export async function insertChatIfAbsent(queryable: Queryable, chat: StoredChat): Promise<boolean> {
  const { rowCount } = await queryable.query(
    `INSERT INTO chats (id, channel, started_at, transcript, redactions)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO NOTHING`,
    [chat.id, chat.channel, chat.startedAt, JSON.stringify(chat.transcript), JSON.stringify(chat.redactions)],
  );
  return (rowCount ?? 0) > 0;
}

export async function listChatIds(queryable: Queryable): Promise<Set<string>> {
  const { rows } = await queryable.query<{ id: string }>("SELECT id FROM chats");
  return new Set(rows.map((row) => row.id));
}
