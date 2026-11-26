import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getIndexVersion } from "../../src/db/app-state.js";
import { runSeed } from "../../src/ingest/seed.js";
import { EXTRACTIVE_MODEL_NAME } from "../../src/llm/extractive-answer-model.js";
import { NO_TOKEN_USAGE, type ChatSummarizer } from "../../src/llm/llm.types.js";
import { createFakeEmbedder } from "../helpers/fake-embedder.js";
import { FIXTURE_DATA_DIR } from "../helpers/test-config.js";
import { createTestPool, resetDatabase } from "../helpers/db.js";
import { seedFixtures } from "../helpers/seed.js";

const pool = createTestPool();

async function snapshot() {
  const documents = await pool.query<{ source_ref: string; content_hash: string; updated_at: Date }>(
    "SELECT source_ref, content_hash, updated_at FROM documents ORDER BY source_ref",
  );
  const candidates = await pool.query<{ chat_id: string; status: string; reviewed_at: Date | null }>(
    "SELECT chat_id, status, reviewed_at FROM qa_candidates ORDER BY chat_id",
  );
  const chunks = await pool.query<{ id: string }>("SELECT id FROM chunks ORDER BY id");
  return { documents: documents.rows, candidates: candidates.rows, chunks: chunks.rows, indexVersion: await getIndexVersion(pool) };
}

beforeAll(async () => {
  await resetDatabase(pool);
});

afterAll(async () => {
  await resetDatabase(pool);
  await pool.end();
});

describe("runSeed", () => {
  it("loads, redacts, summarizes, reviews and measures the fixture data", async () => {
    const result = await seedFixtures(pool);

    expect(result.products).toBe(4);
    expect(result.orders).toBe(3);
    expect(result.sync).toEqual([
      { sourceType: "manual", total: 7, indexed: 7, removed: 0, chunks: 8 },
      { sourceType: "faq", total: 4, indexed: 4, removed: 0, chunks: 4 },
      { sourceType: "product", total: 4, indexed: 4, removed: 0, chunks: 4 },
      { sourceType: "order", total: 18, indexed: 18, removed: 0, chunks: 18 },
    ]);
    expect(result.chats).toEqual({ total: 7, imported: 7, alreadyImported: 0, summaryCostUsd: 0 });
    // No chat has leave_pending, so the newest 15% (chat 7) stays pending; of the rest, 1, 2, 3, 6 are
    // "good", 4 is outdated and 5 is wrong. Chat 3's summary keeps an order total its ground truth
    // lists as a case value, so the reviewer rejects it too.
    expect(result.review).toEqual({ approved: 3, rejected: 3, leftPending: 1 });
    expect(result.piiReport).toEqual({
      chats_scanned: 7,
      pii_planted: 12,
      pii_removed: 12,
      recall: 1,
      by_type: [
        { type: "name", planted: 5, removed: 5 },
        { type: "phone", planted: 3, removed: 3 },
        { type: "national_id", planted: 1, removed: 1 },
        { type: "email", planted: 1, removed: 1 },
        { type: "bank_account", planted: 1, removed: 1 },
        { type: "address", planted: 1, removed: 1 },
      ],
      by_difficulty: [
        { difficulty: "standard", planted: 12, removed: 12 },
        { difficulty: "hard", planted: 0, removed: 0 },
      ],
      // "คุณวรรณา", a staff member named by the agent, is redacted but was not planted.
      false_positives: 1,
    });

    const { rows: candidates } = await pool.query<{ chat_id: string; status: string }>(
      "SELECT chat_id, status FROM qa_candidates ORDER BY chat_id",
    );
    expect(candidates).toEqual([
      { chat_id: "chat-0001", status: "approved" },
      { chat_id: "chat-0002", status: "approved" },
      { chat_id: "chat-0003", status: "rejected" },
      { chat_id: "chat-0004", status: "rejected" },
      { chat_id: "chat-0005", status: "rejected" },
      { chat_id: "chat-0006", status: "approved" },
      { chat_id: "chat-0007", status: "pending" },
    ]);
    // Approved chats are shared knowledge, not tied to any order.
    const { rows: chatDocs } = await pool.query<{ source_ref: string; order_id: string | null }>(
      "SELECT source_ref, order_id FROM documents WHERE source_type = 'chat' ORDER BY source_ref",
    );
    expect(chatDocs).toEqual([
      { source_ref: "chat:chat-0001", order_id: null },
      { source_ref: "chat:chat-0002", order_id: null },
      { source_ref: "chat:chat-0006", order_id: null },
    ]);
    const { rows: orderDocs } = await pool.query<{ order_id: string; count: number }>(
      "SELECT order_id, COUNT(*) AS count FROM documents WHERE source_type = 'order' GROUP BY order_id ORDER BY order_id",
    );
    expect(orderDocs).toEqual([
      { order_id: "BT2610-0001", count: 6 },
      { order_id: "BT2610-0002", count: 6 },
      { order_id: "BT2610-0003", count: 6 },
    ]);
  });

  it("rejects a summary that keeps a case value listed in the ground truth, with a Thai note", async () => {
    const { rows } = await pool.query<{ answer: string; review_note: string }>(
      "SELECT answer, review_note FROM qa_candidates WHERE chat_id = 'chat-0003'",
    );
    expect(rows[0]?.answer).toContain("1,290 บาท");
    expect(rows[0]?.review_note).toBe("ตรวจแล้ว: ยังมีรายละเอียดเฉพาะของเคสนั้น (ข้อมูลที่ระบุไว้ว่าเป็นของเคสนี้) จึงไม่ใช้เป็นความรู้ทั่วไป");
  });

  it("keeps one shopper's case details out of the shared chat knowledge", async () => {
    // chat-0006's agent also gave that shopper's order number, its ship date and a side remark.
    const { rows } = await pool.query<{ content: string }>("SELECT content FROM documents WHERE source_ref = 'chat:chat-0006'");
    expect(rows[0]?.content).toBe("คำถาม: ของที่สั่งไปยังไม่ถึงเลย ส่งธรรมดาใช้กี่วัน\nคำตอบ: ส่งธรรมดาใช้เวลา 2–4 วันทำการหลังส่งพัสดุครับ");
  });

  it("gives order sections no vectors: they are never searched", async () => {
    const { rows } = await pool.query<{ count: number }>(
      `SELECT COUNT(*) AS count FROM chunk_embeddings e JOIN chunks c ON c.id = e.chunk_id JOIN documents d ON d.id = c.document_id
        WHERE d.source_type = 'order'`,
    );
    expect(rows[0]?.count).toBe(0);
  });

  it("stores only redacted transcripts, never a planted value", async () => {
    const { rows } = await pool.query<{ transcript: string }>("SELECT transcript::text AS transcript FROM chats");
    const stored = rows.map((row) => row.transcript).join("\n");
    for (const planted of ["089-123-4567", "somchai.r@mail.example", "3-1012-34567-89-3", "123-4-56789-0", "02-123-4567", "+66 81 234 5678", "99/12 หมู่ 4", "พิมพ์ชนก", "สมชาย", "อรทัย", "วิภา", "มั่นคง"]) {
      expect(stored).not.toContain(planted);
    }
    expect(stored).toContain("finance@baansabaidee.example");
  });

  it("is idempotent: a second run changes nothing", async () => {
    const before = await snapshot();
    const second = await seedFixtures(pool);

    expect(second.sync.map((sync) => sync.indexed)).toEqual([0, 0, 0, 0]);
    expect(second.chats).toEqual({ total: 7, imported: 0, alreadyImported: 7, summaryCostUsd: 0 });
    expect(second.review).toEqual({ approved: 0, rejected: 0, leftPending: 1 });
    expect(await snapshot()).toEqual(before);
  });
});

describe("runSeed's simulated reviewer", () => {
  // A summarizer that keeps one shopper's details, as a model might.
  const caseSpecificSummarizer: ChatSummarizer = {
    name: EXTRACTIVE_MODEL_NAME,
    summarize: async () => ({
      question: "ของส่งแล้วหรือยังคะ",
      answer: "ออเดอร์ BT2610-0001 ส่งแล้วเมื่อ 21 ต.ค. ค่ะ",
      model: EXTRACTIVE_MODEL_NAME,
      usage: NO_TOKEN_USAGE,
    }),
  };

  it("rejects a good chat whose summary still carries case details, with a Thai note", async () => {
    await resetDatabase(pool);
    const result = await runSeed({
      pool,
      dataDir: FIXTURE_DATA_DIR,
      embedders: [createFakeEmbedder("e5-small")],
      chatSummarizer: caseSpecificSummarizer,
      log: () => {},
    });

    expect(result.review).toEqual({ approved: 0, rejected: 6, leftPending: 1 });
    const { rows } = await pool.query<{ review_note: string }>("SELECT review_note FROM qa_candidates WHERE chat_id = 'chat-0001'");
    expect(rows[0]?.review_note).toBe("ตรวจแล้ว: ยังมีรายละเอียดเฉพาะของเคสนั้น (เลขคำสั่งซื้อ, วันที่ของเคส) จึงไม่ใช้เป็นความรู้ทั่วไป");
    expect((await pool.query("SELECT 1 FROM documents WHERE source_type = 'chat'")).rowCount).toBe(0);
  });
});

describe("runSeed's simulated reviewer and personal data", () => {
  // As if the redactor had missed chat-0001's planted name and the summary kept it.
  const leakySummarizer: ChatSummarizer = {
    name: EXTRACTIVE_MODEL_NAME,
    summarize: async () => ({
      question: "กรอกที่อยู่ผิด ต้องแก้ยังไง",
      answer: "คุณพิมพ์ชนกแก้ที่อยู่ได้เองที่หน้า คำสั่งซื้อของฉัน ค่ะ",
      model: EXTRACTIVE_MODEL_NAME,
      usage: NO_TOKEN_USAGE,
    }),
  };

  it("rejects a good chat whose summary still holds a value planted in that chat", async () => {
    await resetDatabase(pool);
    await runSeed({
      pool,
      dataDir: FIXTURE_DATA_DIR,
      embedders: [createFakeEmbedder("e5-small")],
      chatSummarizer: leakySummarizer,
      log: () => {},
    });

    const { rows } = await pool.query<{ chat_id: string; status: string; review_note: string }>(
      "SELECT chat_id, status, review_note FROM qa_candidates WHERE chat_id IN ('chat-0001', 'chat-0002') ORDER BY chat_id",
    );
    expect(rows).toEqual([
      { chat_id: "chat-0001", status: "rejected", review_note: "ตรวจแล้ว: มีข้อมูลส่วนตัวหลงเหลือ" },
      // The same text holds none of chat-0002's planted values.
      { chat_id: "chat-0002", status: "approved", review_note: "ตรวจแล้ว: ข้อมูลถูกต้อง เป็นปัจจุบัน และใช้ได้กับทุกเคส" },
    ]);
  });

  it("counts an address as still there when only its house number is left", async () => {
    await resetDatabase(pool);
    await runSeed({
      pool,
      dataDir: FIXTURE_DATA_DIR,
      embedders: [createFakeEmbedder("e5-small")],
      chatSummarizer: {
        ...leakySummarizer,
        summarize: async () => ({ ...(await leakySummarizer.summarize([])), answer: "ส่งไปบ้านเลขที่ 99/12 ได้เลยค่ะ" }),
      },
      log: () => {},
    });
    const { rows } = await pool.query<{ review_note: string }>("SELECT review_note FROM qa_candidates WHERE chat_id = 'chat-0001'");
    expect(rows[0]?.review_note).toBe("ตรวจแล้ว: มีข้อมูลส่วนตัวหลงเหลือ");
  });
});
