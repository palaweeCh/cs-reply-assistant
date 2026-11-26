import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getIndexVersion } from "../../src/db/app-state.js";
import { runMigrations } from "../../src/db/migrate.js";
import { createFakeEmbedder } from "../helpers/fake-embedder.js";
import { syncDocuments } from "../../src/ingest/indexer.js";
import type { SourceDocument } from "../../src/ingest/source-document.js";
import { createTestPool, resetDatabase } from "../helpers/db.js";

const pool = createTestPool();
const e5 = createFakeEmbedder("e5-small");
const bge = createFakeEmbedder("bge-m3");

const longBody = Array.from({ length: 30 }, (_, index) => `ประโยคที่${index}อธิบายขั้นตอนการปิดงวดเงินเดือนอย่างละเอียด`).join(" ");
const documents: SourceDocument[] = [
  { sourceRef: "manual:test#short", sourceType: "manual", orderId: null, title: "คู่มือ › ทดสอบ › สั้น", content: "เนื้อหาสั้น" },
  { sourceRef: "manual:test#long", sourceType: "manual", orderId: null, title: "คู่มือ › ทดสอบ › ยาว", content: longBody },
];

async function countRows(table: "documents" | "chunks" | "chunk_embeddings"): Promise<number> {
  const { rows } = await pool.query<{ count: number }>(`SELECT COUNT(*) AS count FROM ${table}`);
  return rows[0]?.count ?? 0;
}

beforeEach(async () => {
  await resetDatabase(pool);
});

afterAll(async () => {
  await resetDatabase(pool);
  await pool.end();
});

describe("runMigrations", () => {
  it("is idempotent once the schema exists", async () => {
    expect(await runMigrations(pool)).toEqual([]);
    const { rows } = await pool.query<{ name: string }>("SELECT name FROM schema_migrations ORDER BY name");
    expect(rows.map((row) => row.name)).toEqual([
      "001_init.sql",
      "002_budget_holds_and_cache_hits.sql",
      "003_one_cache_hit_row_per_day.sql",
      "004_shop_orders.sql",
    ]);
  });
});

describe("syncDocuments", () => {
  it("indexes new documents with chunks, tokens and one vector per embedder, and bumps the index version", async () => {
    const result = await syncDocuments(pool, [e5, bge], "manual", documents);

    expect(result).toEqual({ sourceType: "manual", total: 2, indexed: 2, removed: 0, chunks: result.chunks });
    expect(result.chunks).toBeGreaterThan(2);
    expect(await countRows("documents")).toBe(2);
    expect(await countRows("chunks")).toBe(result.chunks);
    expect(await countRows("chunk_embeddings")).toBe(result.chunks * 2);
    expect(await getIndexVersion(pool)).toBe(2);

    const { rows } = await pool.query<{ content: string; search_tokens: string }>(
      "SELECT c.content, c.search_tokens FROM chunks c JOIN documents d ON d.id = c.document_id WHERE d.source_ref = 'manual:test#short'",
    );
    expect(rows).toEqual([{ content: "คู่มือ › ทดสอบ › สั้น\nเนื้อหาสั้น", search_tokens: "คู่มือ ทดสอบ สั้น เนื้อหา สั้น" }]);
  });

  it("skips unchanged documents and keeps the index version", async () => {
    await syncDocuments(pool, [e5], "manual", documents);
    const second = await syncDocuments(pool, [e5], "manual", documents);
    expect(second).toEqual({ sourceType: "manual", total: 2, indexed: 0, removed: 0, chunks: 0 });
    expect(await getIndexVersion(pool)).toBe(2);
  });

  it("re-indexes a changed document and deletes a vanished one", async () => {
    await syncDocuments(pool, [e5], "manual", documents);
    const changed = [{ ...documents[0]!, content: "เนื้อหาใหม่" }];
    const result = await syncDocuments(pool, [e5], "manual", changed);

    expect(result).toEqual({ sourceType: "manual", total: 1, indexed: 1, removed: 1, chunks: 1 });
    expect(await countRows("documents")).toBe(1);
    expect(await countRows("chunks")).toBe(1);
    expect(await getIndexVersion(pool)).toBe(3);
  });

  it("re-indexes unchanged documents that miss a newly added embedder", async () => {
    await syncDocuments(pool, [e5], "manual", documents);
    const result = await syncDocuments(pool, [e5, bge], "manual", documents);
    expect(result.indexed).toBe(2);
    const { rows } = await pool.query<{ embedder: string; count: number }>(
      "SELECT embedder, COUNT(*) AS count FROM chunk_embeddings GROUP BY embedder ORDER BY embedder",
    );
    expect(rows.map((row) => row.embedder)).toEqual(["bge-m3", "e5-small"]);
    expect(rows[0]?.count).toBe(rows[1]?.count);
  });

  it("refuses documents of another source type", async () => {
    await expect(syncDocuments(pool, [e5], "faq", documents)).rejects.toThrow("manual:test#short is not a faq document");
  });
});
