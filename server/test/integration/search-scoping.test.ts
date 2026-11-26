import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SearchMode } from "@cs/shared";
import { createStaticEmbedderRegistry } from "../../src/embeddings/registry.js";
import { syncDocuments } from "../../src/ingest/indexer.js";
import { createSearchService } from "../../src/search/search-service.js";
import { createTestPool, resetDatabase } from "../helpers/db.js";
import { createFakeEmbedder } from "../helpers/fake-embedder.js";
import { indexFixtureKnowledge } from "../helpers/fixtures.js";

const ORDER_A = "BT2610-0001";
const ORDER_B = "BT2610-0003";
const PLANTED_REF = "faq:planted-order-b-secret";
const PLANTED_QUESTION = "รหัสรับของที่ตู้ล็อกเกอร์คืออะไร นกกระเรียนทองคำ";

const pool = createTestPool();
const embedder = createFakeEmbedder("e5-small");
const search = createSearchService(pool, createStaticEmbedderRegistry([embedder]));

beforeAll(async () => {
  await resetDatabase(pool);
  await indexFixtureKnowledge(pool, [embedder]);
  // A searchable fact that belongs only to order B (order sections themselves are never searched).
  await syncDocuments(pool, [embedder], "faq", [
    {
      sourceRef: PLANTED_REF,
      sourceType: "faq",
      orderId: ORDER_B,
      title: "คำถามที่พบบ่อย › รหัสรับของที่ตู้ล็อกเกอร์",
      content: "คำถาม: รหัสรับของที่ตู้ล็อกเกอร์คืออะไร\nคำตอบ: รหัสรับของคือ นกกระเรียนทองคำ 7781",
    },
  ]);
});

afterAll(async () => {
  await resetDatabase(pool);
  await pool.end();
});

const MODES: SearchMode[] = ["keyword", "vector", "hybrid"];

describe.each(MODES)("order scoping in %s mode", (mode) => {
  const searchAs = (orderId: string | null) =>
    search.searchChunks({ question: PLANTED_QUESTION, scope: { orderId }, mode, embedder: "e5-small", topK: 50 });

  it("finds the planted fact for order B itself (positive control)", async () => {
    const refs = (await searchAs(ORDER_B)).map((chunk) => chunk.sourceRef);
    expect(refs[0]).toBe(PLANTED_REF);
  });

  it("never returns order B's fact to order A", async () => {
    const chunks = await searchAs(ORDER_A);
    expect(chunks.map((chunk) => chunk.sourceRef)).not.toContain(PLANTED_REF);
    for (const chunk of chunks) expect([null, ORDER_A]).toContain(chunk.orderId);
  });

  it("never returns order knowledge to a general question", async () => {
    const chunks = await searchAs(null);
    expect(chunks.map((chunk) => chunk.sourceRef)).not.toContain(PLANTED_REF);
    for (const chunk of chunks) expect(chunk.orderId).toBeNull();
  });
});

describe.each(MODES)("order sections in %s mode", (mode) => {
  it("are never returned by search, even for their own order", async () => {
    const chunks = await search.searchChunks({
      question: "คำสั่งซื้อ BT2610-0003 ถุงผ้าลายช้าง ของแถม ขอนแก่น เก็บเงินปลายทาง ผ้าห่มนาโน",
      scope: { orderId: ORDER_B },
      mode,
      embedder: "e5-small",
      topK: 50,
    });
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks.filter((chunk) => chunk.sourceType === "order")).toEqual([]);
  });
});

describe("retrieval ranking", () => {
  it("ranks the matching policy section first for a policy question (hybrid)", async () => {
    const chunks = await search.searchChunks({
      question: "ยกเลิกคำสั่งซื้อเองได้ไหมคะ",
      scope: { orderId: null },
      mode: "hybrid",
      embedder: "e5-small",
      topK: 8,
    });
    expect(chunks[0]?.sourceRef).toBe("manual:returns#cancel-order");
    expect(chunks.length).toBeLessThanOrEqual(8);
  });

  it("returns nothing in keyword mode when the question has no searchable token", async () => {
    const chunks = await search.searchChunks({
      question: "ครับ ค่ะ",
      scope: { orderId: ORDER_A },
      mode: "keyword",
      embedder: "e5-small",
      topK: 8,
    });
    expect(chunks).toEqual([]);
  });
});
