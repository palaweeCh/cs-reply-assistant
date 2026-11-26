import type { CandidateStatus, ChatMessageView, QaCandidate, QaCandidateDetail, RedactionSummary, SalesChannel } from "@cs/shared";
import type { Queryable } from "../db/pool.js";

interface CandidateRow {
  id: string;
  chat_id: string;
  channel: SalesChannel;
  question: string;
  answer: string;
  status: CandidateStatus;
  review_note: string | null;
  reviewed_at: Date | null;
  created_at: Date;
}

const CANDIDATE_COLUMNS = "id, chat_id, channel, question, answer, status, review_note, reviewed_at, created_at";

function toCandidate(row: CandidateRow): QaCandidate {
  return {
    id: row.id,
    chat_id: row.chat_id,
    channel: row.channel,
    question: row.question,
    answer: row.answer,
    status: row.status,
    review_note: row.review_note,
    reviewed_at: row.reviewed_at?.toISOString() ?? null,
    created_at: row.created_at.toISOString(),
  };
}

export interface CandidateFilter {
  status: CandidateStatus | null;
  channel: SalesChannel | null;
}

/** Adds a pending candidate for a chat unless the chat already has one. */
export async function insertCandidateIfAbsent(
  queryable: Queryable,
  candidate: { chatId: string; channel: SalesChannel; question: string; answer: string },
): Promise<void> {
  await queryable.query(
    `INSERT INTO qa_candidates (chat_id, channel, question, answer) VALUES ($1, $2, $3, $4)
     ON CONFLICT (chat_id) DO NOTHING`,
    [candidate.chatId, candidate.channel, candidate.question, candidate.answer],
  );
}

export async function findCandidate(queryable: Queryable, candidateId: string): Promise<QaCandidate | null> {
  const { rows } = await queryable.query<CandidateRow>(`SELECT ${CANDIDATE_COLUMNS} FROM qa_candidates WHERE id = $1`, [
    candidateId,
  ]);
  return rows[0] ? toCandidate(rows[0]) : null;
}

export async function findCandidateDetail(queryable: Queryable, candidateId: string): Promise<QaCandidateDetail | null> {
  const { rows } = await queryable.query<CandidateRow & { transcript: ChatMessageView[]; redactions: RedactionSummary[] }>(
    `SELECT q.id, q.chat_id, q.channel, q.question, q.answer, q.status, q.review_note, q.reviewed_at, q.created_at,
            c.transcript, c.redactions
       FROM qa_candidates q
       JOIN chats c ON c.id = q.chat_id
      WHERE q.id = $1`,
    [candidateId],
  );
  const row = rows[0];
  return row ? { ...toCandidate(row), transcript: row.transcript, redactions: row.redactions } : null;
}

/**
 * Moves a candidate from pending to `status`. Returns the updated candidate, or null when it is
 * not pending (or does not exist); the WHERE clause makes concurrent reviews safe.
 */
export async function updatePendingCandidateStatus(
  queryable: Queryable,
  candidateId: string,
  status: Exclude<CandidateStatus, "pending">,
  note: string | null,
): Promise<QaCandidate | null> {
  const { rows } = await queryable.query<CandidateRow>(
    `UPDATE qa_candidates SET status = $2, review_note = $3, reviewed_at = now()
      WHERE id = $1 AND status = 'pending'
     RETURNING ${CANDIDATE_COLUMNS}`,
    [candidateId, status, note],
  );
  return rows[0] ? toCandidate(rows[0]) : null;
}

function candidateFilterSql(filter: CandidateFilter): { where: string; params: unknown[] } {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (filter.status !== null) {
    params.push(filter.status);
    conditions.push(`status = $${params.length}`);
  }
  if (filter.channel !== null) {
    params.push(filter.channel);
    conditions.push(`channel = $${params.length}`);
  }
  return { where: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "", params };
}

/** One page of candidates, newest first (index qa_candidates_status_created_idx). */
export async function listCandidates(
  queryable: Queryable,
  filter: CandidateFilter,
  page: { limit: number; offset: number },
): Promise<QaCandidate[]> {
  const { where, params } = candidateFilterSql(filter);
  const { rows } = await queryable.query<CandidateRow>(
    `SELECT ${CANDIDATE_COLUMNS} FROM qa_candidates ${where}
      ORDER BY created_at DESC, chat_id DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, page.limit, page.offset],
  );
  return rows.map(toCandidate);
}

export async function countCandidates(queryable: Queryable, filter: CandidateFilter): Promise<number> {
  const { where, params } = candidateFilterSql(filter);
  const { rows } = await queryable.query<{ count: number }>(`SELECT COUNT(*) AS count FROM qa_candidates ${where}`, params);
  return rows[0]?.count ?? 0;
}

export async function countCandidatesByStatus(queryable: Queryable): Promise<Record<CandidateStatus, number>> {
  const { rows } = await queryable.query<{ status: CandidateStatus; count: number }>(
    "SELECT status, COUNT(*) AS count FROM qa_candidates GROUP BY status",
  );
  const counts: Record<CandidateStatus, number> = { pending: 0, approved: 0, rejected: 0 };
  for (const row of rows) counts[row.status] = row.count;
  return counts;
}

/** id and status of the candidate made from a chat, or null when the chat has none. */
export async function findCandidateOfChat(
  queryable: Queryable,
  chatId: string,
): Promise<{ id: string; status: CandidateStatus } | null> {
  const { rows } = await queryable.query<{ id: string; status: CandidateStatus }>(
    "SELECT id, status FROM qa_candidates WHERE chat_id = $1",
    [chatId],
  );
  return rows[0] ?? null;
}
