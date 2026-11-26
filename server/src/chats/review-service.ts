import type { QaCandidate } from "@cs/shared";
import { bumpIndexVersion } from "../db/app-state.js";
import type { Pool } from "../db/pool.js";
import { withTransaction } from "../db/transaction.js";
import type { Embedder } from "../embeddings/embedder.js";
import { AppError } from "../errors.js";
import { prepareDocument, writePreparedDocument } from "../ingest/indexer.js";
import type { SourceDocument } from "../ingest/source-document.js";
import { redact } from "../pii/redact.js";
import { findCandidate, updatePendingCandidateStatus } from "./candidate-repository.js";

/** The knowledge document an approved candidate becomes (source_ref chat:<chat_id>, shared knowledge). */
export function chatQaDocument(candidate: QaCandidate): SourceDocument {
  return {
    sourceRef: `chat:${candidate.chat_id}`,
    sourceType: "chat",
    orderId: null,
    title: `ถาม-ตอบจากแชตเก่า › ${candidate.question}`,
    content: `คำถาม: ${candidate.question}\nคำตอบ: ${candidate.answer}`,
  };
}

/** Review notes are shown publicly; personal data is removed before they are stored. */
function redactNote(note: string | null): string | null {
  return note === null ? null : redact(note).text;
}

/**
 * Approves a pending candidate and indexes it as a `chat` document. The status change, the
 * document, its chunks and the index-version bump commit together or not at all.
 */
export async function approveCandidate(
  pool: Pool,
  embedders: Embedder[],
  candidateId: string,
  note: string | null,
): Promise<QaCandidate> {
  const candidate = await getPendingCandidate(pool, candidateId);
  // Embedding is slow and needs no lock; do it before the transaction.
  const prepared = await prepareDocument(chatQaDocument(candidate), embedders);
  return withTransaction(pool, async (transaction) => {
    const approved = await updatePendingCandidateStatus(transaction, candidateId, "approved", redactNote(note));
    if (!approved) throw new AppError("INVALID_STATE", "รายการนี้ถูกตรวจไปแล้ว");
    await writePreparedDocument(transaction, prepared);
    await bumpIndexVersion(transaction);
    return approved;
  });
}

export async function rejectCandidate(pool: Pool, candidateId: string, note: string | null): Promise<QaCandidate> {
  const rejected = await updatePendingCandidateStatus(pool, candidateId, "rejected", redactNote(note));
  if (rejected) return rejected;
  await getPendingCandidate(pool, candidateId);
  throw new AppError("INVALID_STATE", "รายการนี้ถูกตรวจไปแล้ว");
}

/** The candidate if it exists and is pending; NOT_FOUND or INVALID_STATE otherwise. */
async function getPendingCandidate(pool: Pool, candidateId: string): Promise<QaCandidate> {
  const candidate = await findCandidate(pool, candidateId);
  if (!candidate) throw new AppError("NOT_FOUND", "ไม่พบรายการที่ต้องการตรวจ");
  if (candidate.status !== "pending") throw new AppError("INVALID_STATE", "รายการนี้ถูกตรวจไปแล้ว");
  return candidate;
}
