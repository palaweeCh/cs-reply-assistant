import type { PiiReport, SourceType } from "@cs/shared";
import { CASE_DETAIL_LABELS, caseDetailsIn, containsCaseValue } from "../chats/case-details.js";
import { importChats, redactChat, type ChatImportResult } from "../chats/chat-import.js";
import { ChatFileSchema, type ChatFileEntry } from "../chats/chat-file.js";
import { findCandidate, findCandidateOfChat } from "../chats/candidate-repository.js";
import { approveCandidate, rejectCandidate } from "../chats/review-service.js";
import { runMigrations } from "../db/migrate.js";
import type { Pool } from "../db/pool.js";
import { withTransaction } from "../db/transaction.js";
import type { Embedder } from "../embeddings/embedder.js";
import type { ChatSummarizer } from "../llm/llm.types.js";
import { deleteOrdersNotIn, upsertOrder } from "../orders/order-repository.js";
import { orderSourceDocuments } from "../orders/render-order.js";
import { measurePiiReport, upsertPiiReport, type MeasuredChat } from "../pii/pii-measure.js";
import { namePartsOf } from "../pii/redact.js";
import { productSourceDocument } from "../products/product.js";
import { cleanInput } from "../text-input.js";
import { brandNamesOf, dataPaths, loadCatalog, loadCompany, loadFaqDocuments, loadOrders, readJsonFile } from "./data-files.js";
import { GroundTruthFileSchema, type GroundTruthEntry } from "./ground-truth.js";
import { syncDocuments, type SyncResult } from "./indexer.js";
import { loadManualDocuments } from "./manual-loader.js";
import type { SourceDocument } from "./source-document.js";

/** Without any `leave_pending` flag in the data, the newest share of chats stays pending instead. */
export const FALLBACK_PENDING_SHARE = 0.15;
/** A shorter number in an address (a moo or floor number) is too common to identify it. */
const MIN_ADDRESS_NUMBER_CHARS = 3;

export interface SeedDeps {
  pool: Pool;
  dataDir: string;
  embedders: Embedder[];
  chatSummarizer: ChatSummarizer;
  log: (message: string) => void;
}

export interface SeedResult {
  products: number;
  orders: number;
  sync: SyncResult[];
  chats: ChatImportResult;
  review: { approved: number; rejected: number; leftPending: number };
  piiReport: PiiReport;
}

/**
 * Loads data/ into the database: migrate, orders, manual/FAQ/product/order documents, chats
 * (redacted, summarized), the simulated review and the PII report. Idempotent: a second run
 * changes nothing.
 */
export async function runSeed(deps: SeedDeps): Promise<SeedResult> {
  const { pool, log } = deps;
  const migrations = await runMigrations(pool);
  log(`migrations applied: ${migrations.length}`);

  const paths = dataPaths(deps.dataDir);

  const catalog = await loadCatalog(paths.products);
  const orders = await loadOrders(paths.orders, catalog);
  await withTransaction(pool, async (transaction) => {
    for (const order of orders) await upsertOrder(transaction, order);
    await deleteOrdersNotIn(
      transaction,
      orders.map((order) => order.id),
    );
  });
  log(`products: ${catalog.products.length}, orders: ${orders.length}`);

  const manual = await loadManualDocuments(paths.manualDir);
  const faq = await loadFaqDocuments(paths.faq);
  const company = await loadCompany(paths.company, {
    texts: [...manual, ...faq].map((document) => `${document.title}\n${document.content}`),
    brandNames: brandNamesOf(catalog),
  });
  const sources: [SourceType, SourceDocument[]][] = [
    ["manual", manual],
    ["faq", faq],
    ["product", catalog.products.map((product) => productSourceDocument(product, catalog))],
    ["order", orders.flatMap(orderSourceDocuments)],
  ];
  const sync: SyncResult[] = [];
  for (const [sourceType, documents] of sources) {
    // Order sections are never searched (they are injected when their order is chosen), so they get no vectors.
    const embedders = sourceType === "order" ? [] : deps.embedders;
    const result = await syncDocuments(pool, embedders, sourceType, documents);
    sync.push(result);
    log(`${sourceType}: ${result.total} documents, ${result.indexed} indexed (${result.chunks} chunks), ${result.removed} removed`);
  }

  const chats = await readJsonFile(paths.chats, ChatFileSchema);
  const allowlist = company.allowlist;
  const imported = await importChats(pool, deps.chatSummarizer, chats, allowlist);
  log(
    `chats: ${imported.total} total, ${imported.imported} imported, ${imported.alreadyImported} already imported` +
      `, summary cost $${imported.summaryCostUsd.toFixed(4)} (${deps.chatSummarizer.name})`,
  );

  const groundTruth = await readJsonFile(paths.chats, GroundTruthFileSchema);
  const review = await playReviewer(pool, deps.embedders, groundTruth);
  log(`review: ${review.approved} approved, ${review.rejected} rejected, ${review.leftPending} left pending`);

  const piiReport = measurePiiReport(chats.map((chat) => measuredChat(chat, groundTruth, allowlist)));
  await upsertPiiReport(pool, piiReport);
  log(
    `pii: ${piiReport.pii_removed}/${piiReport.pii_planted} planted values removed (recall ${piiReport.recall}), ` +
      `${piiReport.false_positives} false positives; ` +
      piiReport.by_type.map((entry) => `${entry.type} ${entry.removed}/${entry.planted}`).join(", "),
  );
  return { products: catalog.products.length, orders: orders.length, sync, chats: imported, review, piiReport };
}

/**
 * Plays the human reviewer from ground truth: good → approve, outdated/wrong → reject, except the
 * chats left pending for the demo's review queue. A good chat whose summary still carries details
 * of that one case (an order number, a date, an amount, a side remark) is rejected too: approved
 * chats are shared knowledge. Only pending candidates are touched, so a re-run is a no-op.
 */
async function playReviewer(
  pool: Pool,
  embedders: Embedder[],
  groundTruth: GroundTruthEntry[],
): Promise<SeedResult["review"]> {
  const leftPending = chatsLeftPending(groundTruth);
  const review = { approved: 0, rejected: 0, leftPending: leftPending.size };
  for (const entry of groundTruth) {
    if (leftPending.has(entry.id)) continue;
    const candidate = await findCandidateOfChat(pool, entry.id);
    if (!candidate || candidate.status !== "pending") continue;
    const reason = await rejectionReason(pool, candidate.id, entry._ground_truth);
    if (reason === null) {
      await approveCandidate(pool, embedders, candidate.id, "ตรวจแล้ว: ข้อมูลถูกต้อง เป็นปัจจุบัน และใช้ได้กับทุกเคส");
      review.approved += 1;
    } else {
      await rejectCandidate(pool, candidate.id, `ตรวจแล้ว: ${reason}`);
      review.rejected += 1;
    }
  }
  return review;
}

/**
 * Why the simulated reviewer rejects a candidate, or null to approve it. It stands in for a human
 * reviewer, who would also reject a good chat's summary that still holds personal data the redactor
 * missed, or a detail of that one case: one the patterns recognize (order or tracking number, case
 * date or amount, side remark), or one the ground truth lists as written.
 */
async function rejectionReason(
  pool: Pool,
  candidateId: string,
  truth: GroundTruthEntry["_ground_truth"],
): Promise<string | null> {
  if (truth.quality === "outdated") return "ข้อมูลเก่า ไม่ตรงกับนโยบายปัจจุบัน";
  if (truth.quality === "wrong") return "คำตอบของเจ้าหน้าที่ไม่ถูกต้อง";
  const candidate = await findCandidate(pool, candidateId);
  if (!candidate || candidate.question === "" || candidate.answer === "") return "สรุปเป็นคำถามและคำตอบที่ใช้ซ้ำได้ไม่ได้";
  const summary = `${candidate.question}\n${candidate.answer}`;
  if (truth.pii.some((pii) => isStillIn(summary, pii))) return "มีข้อมูลส่วนตัวหลงเหลือ";
  const labels = caseDetailsIn(summary).map((detail) => CASE_DETAIL_LABELS[detail]);
  const listed = [...truth.case_values, ...truth.order_refs].filter((value) => containsCaseValue(summary, value));
  if (labels.length === 0 && listed.length === 0) return null;
  const what = labels.length > 0 ? labels.join(", ") : "ข้อมูลที่ระบุไว้ว่าเป็นของเคสนี้";
  return `ยังมีรายละเอียดเฉพาะของเคสนั้น (${what}) จึงไม่ใช้เป็นความรู้ทั่วไป`;
}

/**
 * Whether a planted value is still in `text`, ignoring whitespace: a name by any of its parts, an
 * address by its whole text or any of its numbers (house, room, postal code), anything else whole.
 */
function isStillIn(text: string, pii: GroundTruthEntry["_ground_truth"]["pii"][number]): boolean {
  const haystack = withoutSpaces(cleanInput(text));
  const value = cleanInput(pii.value);
  const pieces =
    pii.type === "name"
      ? namePartsOf(value)
      : pii.type === "address"
        ? [value, ...value.split(/[\s,|]+/).filter((piece) => /\d/.test(piece) && piece.length >= MIN_ADDRESS_NUMBER_CHARS)]
        : [value];
  return pieces.some((piece) => haystack.includes(withoutSpaces(piece)));
}

function withoutSpaces(text: string): string {
  return text.replace(/\s+/g, "");
}

/**
 * Chats whose candidate stays pending: those flagged `leave_pending`, or, when no chat carries the
 * flag at all, the newest FALLBACK_PENDING_SHARE by start time.
 */
export function chatsLeftPending(groundTruth: GroundTruthEntry[]): Set<string> {
  if (groundTruth.some((entry) => entry._ground_truth.leave_pending !== undefined)) {
    return new Set(groundTruth.filter((entry) => entry._ground_truth.leave_pending === true).map((entry) => entry.id));
  }
  const newestFirst = [...groundTruth].sort((left, right) => Date.parse(right.started_at) - Date.parse(left.started_at));
  const pendingCount = Math.round(groundTruth.length * FALLBACK_PENDING_SHARE);
  return new Set(newestFirst.slice(0, pendingCount).map((entry) => entry.id));
}

function measuredChat(chat: ChatFileEntry, groundTruth: GroundTruthEntry[], allowlist: string[]): MeasuredChat {
  const redacted = redactChat(chat, allowlist);
  return {
    originalTexts: chat.messages.map((message) => message.text),
    redactedTexts: redacted.transcript.map((message) => message.text),
    spans: redacted.results.flatMap((result) => result.spans),
    planted: groundTruth.find((entry) => entry.id === chat.id)?._ground_truth.pii ?? [],
  };
}
