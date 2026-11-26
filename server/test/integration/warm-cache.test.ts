import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WARM_CACHE_VISITOR } from "../../src/usage/visitor.js";
import { warmSuggestedQuestions } from "../../src/answer/warm-cache.js";
import { runWarmCache } from "../../src/scripts/warm-cache-cli.js";
import { createTestPool, resetDatabase } from "../helpers/db.js";
import { createFakeEmbedder } from "../helpers/fake-embedder.js";
import { indexFixtureKnowledge } from "../helpers/fixtures.js";
import { createTestApp, type TestApp } from "../helpers/test-app.js";

const pool = createTestPool();
let testApp: TestApp;

beforeAll(async () => {
  await resetDatabase(pool);
  await indexFixtureKnowledge(pool, [createFakeEmbedder("e5-small")]);
  testApp = await createTestApp(pool);
});

afterAll(async () => {
  await resetDatabase(pool);
  await pool.end();
});

describe("warm cache", () => {
  it("is skipped for the extractive provider unless forced", async () => {
    const messages: string[] = [];
    await runWarmCache(testApp.context, false, (message) => messages.push(message));
    expect(messages).toEqual(["skipped: LLM_PROVIDER is extractive (pass --force to warm it anyway)"]);
    expect((await pool.query("SELECT 1 FROM answer_cache")).rowCount).toBe(0);
  });

  it("answers and caches every suggested question for its order, then reports a second run as already cached", async () => {
    const first = await warmSuggestedQuestions(testApp.context.answerService, testApp.context.appDeps.suggestedQuestions, () => {});
    expect(first).toEqual({ already_cached: 0, answered: 4, not_found: 0, refused: 0, failed: 0 });
    const { rows } = await pool.query<{ visitor_hash: string; order_id: string | null }>(
      "SELECT DISTINCT visitor_hash, order_id FROM query_logs ORDER BY order_id NULLS FIRST",
    );
    expect(rows).toEqual([
      { visitor_hash: WARM_CACHE_VISITOR, order_id: null },
      { visitor_hash: WARM_CACHE_VISITOR, order_id: "BT2610-0001" },
      { visitor_hash: WARM_CACHE_VISITOR, order_id: "BT2610-0002" },
    ]);
    expect((await pool.query("SELECT 1 FROM usage_daily")).rowCount).toBe(0);

    const second = await warmSuggestedQuestions(testApp.context.answerService, testApp.context.appDeps.suggestedQuestions, () => {});
    expect(second).toEqual({ already_cached: 4, answered: 0, not_found: 0, refused: 0, failed: 0 });
  });

  it("makes a suggested question a free cache hit for visitors", async () => {
    const response = await request(testApp.app)
      .post("/api/ask")
      .send({ order_id: "BT2610-0002", question: "ต้องชำระเงินภายในวันไหนคะ" });
    expect(response.status).toBe(200);
    expect(response.body.cached).toBe(true);
    expect(response.body).toMatchObject({ status: "answered", cs_note: null });
    expect(response.body.answer).toMatch(/แจ้งกลับมาได้เลยนะคะ$/);
    expect(response.body.quota.remaining_today).toBe(20);
  });
});
