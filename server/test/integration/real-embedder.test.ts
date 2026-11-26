import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createLocalEmbedderRegistry } from "../../src/embeddings/registry.js";
import { createSearchService } from "../../src/search/search-service.js";
import { createTestPool, resetDatabase } from "../helpers/db.js";
import { indexFixtureKnowledge } from "../helpers/fixtures.js";
import { MODEL_CACHE_DIR } from "../helpers/test-config.js";

// End to end with the real multilingual-e5-small ONNX model from the local cache.
const pool = createTestPool();
const registry = createLocalEmbedderRegistry(MODEL_CACHE_DIR);
const search = createSearchService(pool, registry);

beforeAll(async () => {
  await resetDatabase(pool);
  await indexFixtureKnowledge(pool, [registry.get("e5-small")]);
}, 120_000);

afterAll(async () => {
  await resetDatabase(pool);
  await pool.end();
});

describe("real e5-small embedder", () => {
  it("produces 384-dimensional unit vectors", async () => {
    const vector = await registry.get("e5-small").embedQuery("ลืมรหัสผ่าน");
    expect(vector).toHaveLength(384);
    const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
    expect(norm).toBeCloseTo(1, 5);
  });

  it("finds a paraphrased question by vector search alone", async () => {
    const chunks = await search.searchChunks({
      question: "จำรหัสผ่านสมาชิกไม่ได้ เข้าสู่ระบบไม่ได้ ทำยังไงดี",
      scope: { orderId: null },
      mode: "vector",
      embedder: "e5-small",
      topK: 3,
    });
    expect(chunks[0]?.sourceRef).toBe("faq:faq-001");
    expect(chunks.every((chunk) => chunk.orderId === null)).toBe(true);
  });
});
