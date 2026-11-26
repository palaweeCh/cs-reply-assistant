import Anthropic from "@anthropic-ai/sdk";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NOT_FOUND_REPLY } from "../../src/answer/not-found-message.js";
import { countQuestionsOnDay } from "../../src/usage/usage-repository.js";
import { visitorHashOf } from "../../src/usage/visitor.js";
import { createTestPool, resetDatabase } from "../helpers/db.js";
import { betaMessage, createFakeClaude, type FakeClaude } from "../helpers/fake-claude.js";
import { createFakeEmbedder } from "../helpers/fake-embedder.js";
import { indexFixtureKnowledge } from "../helpers/fixtures.js";
import { createTestApp } from "../helpers/test-app.js";
import { testConfig } from "../helpers/test-config.js";

const pool = createTestPool();
const ORDER = "BT2610-0001";
const VISITOR_IP = "198.51.100.9";
const VISITOR = visitorHashOf(testConfig().ipHashSalt, VISITOR_IP);
const QUESTION = { order_id: ORDER, question: "ค่าจัดส่งของคำสั่งซื้อนี้กี่บาทคะ" };
// Context order: the order's 6 sections first (summary S1, items S2, payment S3, shipping S4,
// timeline S5, notes S6), then retrieved chunks.
const SHIPPING_SOURCE_ID = "S4";
const SHIPPING_QUOTE = "ค่าจัดส่ง: ส่งฟรี (0 บาท)";
const REPLY = "คำสั่งซื้อนี้ส่งฟรี ไม่มีค่าจัดส่งค่ะ";
const clock = () => new Date("2026-03-01T03:00:00.000Z");

let claude: FakeClaude;

async function ask(body: object = QUESTION, options: { config?: object; clock?: () => Date; ip?: string } = {}) {
  const { app } = await createTestApp(pool, {
    clock: options.clock ?? clock,
    claudeClient: claude,
    config: { llmProvider: "anthropic", anthropicApiKey: "test-key-not-used", trustProxy: true, ...options.config },
  });
  return request(app)
    .post("/api/ask")
    .set("X-Forwarded-For", options.ip ?? VISITOR_IP)
    .send(body);
}

async function budgetHoldCount(): Promise<number> {
  const { rows } = await pool.query<{ count: number }>("SELECT COUNT(*) AS count FROM budget_holds");
  return rows[0]?.count ?? 0;
}

async function insertSpend(costUsd: number, createdAt: string): Promise<void> {
  await pool.query(
    `INSERT INTO query_logs (visitor_hash, order_id, question, status, answer, sources, cached, model, cost_usd, latency_ms, created_at)
     VALUES ('someone', NULL, 'q', 'answered', 'a', '[]', false, 'claude-sonnet-5-5', $1, 10, $2)`,
    [costUsd, createdAt],
  );
}

async function loggedCosts() {
  const { rows } = await pool.query<{ model: string; input_tokens: number; output_tokens: number; cost_usd: number; status: string }>(
    "SELECT model, input_tokens, output_tokens, cost_usd, status FROM query_logs ORDER BY created_at",
  );
  return rows;
}

beforeAll(async () => {
  await resetDatabase(pool);
  await indexFixtureKnowledge(pool, [createFakeEmbedder("e5-small")]);
});

beforeEach(async () => {
  claude = createFakeClaude();
  await pool.query("TRUNCATE feedback, query_logs, answer_cache, usage_daily, budget_holds");
});

afterAll(async () => {
  await resetDatabase(pool);
  await pool.end();
});

describe("POST /api/ask with Claude (fake client)", () => {
  it("sends one Sonnet 5.5 request with fallback, low effort, structured output and a cached system prompt", async () => {
    claude.queueBeta(
      betaMessage({ status: "answered", answer: REPLY, citations: [{ source_id: SHIPPING_SOURCE_ID, quote: SHIPPING_QUOTE }] }),
    );
    await ask();

    expect(claude.betaRequests).toHaveLength(1);
    const params = claude.betaRequests[0]!;
    expect(params).toMatchObject({
      model: "claude-sonnet-5-5",
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema" } },
    });
    expect(params).not.toHaveProperty("temperature");
    expect(params).not.toHaveProperty("thinking");
    expect(params.system).toEqual([expect.objectContaining({ type: "text", cache_control: { type: "ephemeral" } })]);
    // The shop's name from company.json is in the (cached, per-deploy) system prompt.
    expect((params.system as { text: string }[])[0]?.text).toContain('of "ร้านบ้านสบายดี", an online shop');
    const userMessage = params.messages[0];
    expect(userMessage?.role).toBe("user");
    expect(userMessage?.content).toContain("<customer_message>\nค่าจัดส่งของคำสั่งซื้อนี้กี่บาทคะ\n</customer_message>");
    expect(userMessage?.content).toContain(`<source id="${SHIPPING_SOURCE_ID}" ref="order:BT2610-0001#shipping"`);
    // Only the chosen order: no other order's sections or number reach the model.
    expect(userMessage?.content).not.toContain("BT2610-0002");
    expect(userMessage?.content).not.toContain("BT2610-0003");
    expect(userMessage?.content).not.toContain("ถุงผ้าลายช้าง");
  });

  it("returns the model's answer with verified sources and logs the cost from token usage", async () => {
    claude.queueBeta(
      betaMessage(
        { status: "answered", answer: REPLY, citations: [{ source_id: SHIPPING_SOURCE_ID, quote: SHIPPING_QUOTE }] },
        { inputTokens: 1000, outputTokens: 200 },
      ),
    );
    const response = await ask();

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: "answered",
      answer: REPLY,
      cs_note: null,
      model: "claude-sonnet-5-5",
      cached: false,
    });
    expect(response.body.sources).toEqual([
      expect.objectContaining({ source_ref: "order:BT2610-0001#shipping", quote: SHIPPING_QUOTE, verified: true }),
    ]);
    // 1000 × $2 + 200 × $10 per million tokens
    expect(await loggedCosts()).toEqual([
      { model: "claude-sonnet-5-5", input_tokens: 1000, output_tokens: 200, cost_usd: 0.004, status: "answered" },
    ]);
  });

  it("keeps an unverified citation flagged when another citation verifies", async () => {
    claude.queueBeta(
      betaMessage({
        status: "answered",
        answer: REPLY,
        citations: [
          { source_id: SHIPPING_SOURCE_ID, quote: SHIPPING_QUOTE },
          { source_id: "S1", quote: "ข้อความที่ไม่มีอยู่จริงในแหล่งข้อมูล" },
        ],
      }),
    );
    const response = await ask();

    expect(response.body.status).toBe("answered");
    expect(response.body.sources.map((source: { source_ref: string; verified: boolean }) => [source.source_ref, source.verified])).toEqual([
      ["order:BT2610-0001#shipping", true],
      ["order:BT2610-0001#summary", false],
    ]);
  });

  it("lists a source cited without a quote with quote null and verified false", async () => {
    claude.queueBeta(
      betaMessage({
        status: "answered",
        answer: REPLY,
        citations: [
          { source_id: SHIPPING_SOURCE_ID, quote: SHIPPING_QUOTE },
          { source_id: "S6", quote: "" },
        ],
      }),
    );
    const response = await ask();

    expect(response.body.sources.map((source: { source_ref: string; quote: string | null; verified: boolean }) => [source.source_ref, source.quote, source.verified])).toEqual([
      ["order:BT2610-0001#shipping", SHIPPING_QUOTE, true],
      ["order:BT2610-0001#notes", null, false],
    ]);
  });

  it("keeps at most 5 citations and drops quotes over 200 characters", async () => {
    const otherSections = ["S1", "S2", "S3", "S5", "S6", "S7", "S8"];
    claude.queueBeta(
      betaMessage({
        status: "answered",
        answer: "ตอบ",
        citations: [
          { source_id: SHIPPING_SOURCE_ID, quote: SHIPPING_QUOTE },
          { source_id: "S1", quote: "ก".repeat(201) },
          ...otherSections.slice(1).map((sourceId) => ({ source_id: sourceId, quote: "ไม่มีในแหล่งข้อมูล" })),
        ],
      }),
    );
    const response = await ask();
    const sources = response.body.sources as { source_ref: string; quote: string | null; verified: boolean }[];

    expect(sources).toHaveLength(5);
    expect(sources[0]).toMatchObject({ source_ref: "order:BT2610-0001#shipping", verified: true });
    expect(sources[1]).toMatchObject({ source_ref: "order:BT2610-0001#summary", quote: null, verified: false });
  });

  it("downgrades an answer cited only without quotes to not_found", async () => {
    claude.queueBeta(betaMessage({ status: "answered", answer: "ตอบโดยไม่อ้างอิง", citations: [{ source_id: SHIPPING_SOURCE_ID, quote: " " }] }));
    const response = await ask();
    expect(response.body).toMatchObject({ status: "not_found", sources: [] });
  });

  it("downgrades an answer whose quotes all fail verification to not_found", async () => {
    claude.queueBeta(
      betaMessage({
        status: "answered",
        answer: "ค่าจัดส่งคือ 40 บาทค่ะ",
        citations: [{ source_id: SHIPPING_SOURCE_ID, quote: "ค่าจัดส่ง: 40 บาท" }],
      }),
    );
    const response = await ask();

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("not_found");
    expect(response.body.sources).toEqual([]);
    expect(response.body.answer).toBe(NOT_FOUND_REPLY);
    expect(response.body.cs_note).toMatch(/^ไม่พบข้อมูลเรื่องนี้ในฐานความรู้/);
  });

  it("passes through a not_found decision as the holding reply, with the escalation in the CS note", async () => {
    claude.queueBeta(betaMessage({ status: "not_found", answer: "", citations: [] }));
    const response = await ask({ order_id: null, question: "ร้านรับชำระเงินเป็นคริปโตไหมคะ" });

    expect(response.body).toMatchObject({ status: "not_found", answer: NOT_FOUND_REPLY, sources: [], model: "claude-sonnet-5-5" });
    expect(response.body.cs_note).toContain("ทีมจัดส่ง");
  });

  it("turns a refusal into not_found, logs its cost, and does not cache it", async () => {
    claude.queueBeta(betaMessage(null, { stopReason: "refusal", inputTokens: 500, outputTokens: 0 }));
    claude.queueBeta(betaMessage({ status: "answered", answer: "ตอบได้", citations: [{ source_id: SHIPPING_SOURCE_ID, quote: SHIPPING_QUOTE }] }));

    const refused = await ask();
    expect(refused.status).toBe(200);
    expect(refused.body).toMatchObject({ status: "not_found", answer: NOT_FOUND_REPLY, sources: [], cached: false });
    expect(refused.body.cs_note).toMatch(/^ไม่พบข้อมูลเรื่องนี้ในฐานความรู้/);

    const retried = await ask();
    expect(retried.body).toMatchObject({ status: "answered", cached: false });
    expect(claude.betaRequests).toHaveLength(2);
    expect((await loggedCosts())[0]).toEqual({
      model: "claude-sonnet-5-5",
      input_tokens: 500,
      output_tokens: 0,
      cost_usd: 0.001,
      status: "not_found",
    });
  });

  it("returns 503 LLM_UNAVAILABLE on a connection failure and gives the question back", async () => {
    claude.queueBeta(new Anthropic.APIConnectionError({ message: "connection refused" }));
    const response = await ask();

    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      error: { code: "LLM_UNAVAILABLE", message: "ระบบสร้างคำตอบขัดข้องชั่วคราว กรุณาลองใหม่", retryable: true },
    });
    expect(await countQuestionsOnDay(pool, "2026-03-01", VISITOR)).toBe(0);
    expect(await loggedCosts()).toEqual([]);
  });

  it("returns 503 on a timeout but keeps the question counted and logs the estimated cost", async () => {
    // The request was sent: the model may have run and billed it, with usage unknown.
    claude.queueBeta(new Anthropic.APIConnectionTimeoutError({ message: "Request timed out." }));
    const response = await ask();

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe("LLM_UNAVAILABLE");
    // 8000 × $2 + 2000 × $10 per million tokens: the budget hold's estimate
    expect(await loggedCosts()).toEqual([
      { model: "claude-sonnet-5-5", input_tokens: 0, output_tokens: 0, cost_usd: 0.036, status: "not_found" },
    ]);
    const { rows } = await pool.query<{ failed: boolean }>("SELECT failed FROM query_logs");
    expect(rows).toEqual([{ failed: true }]);
    expect(await countQuestionsOnDay(pool, "2026-03-01", VISITOR)).toBe(1);
    expect(await budgetHoldCount()).toBe(0);
  });

  it("returns 503 LLM_UNAVAILABLE on rate limiting and overload", async () => {
    claude.queueBeta(Anthropic.APIError.generate(429, { type: "error", error: { type: "rate_limit_error" } }, "rate limited", new Headers()));
    expect((await ask()).status).toBe(503);
    claude.queueBeta(Anthropic.APIError.generate(529, { type: "error", error: { type: "overloaded_error" } }, "overloaded", new Headers()));
    expect((await ask()).status).toBe(503);
  });

  it("returns 500 INTERNAL_ERROR without details on a request the API rejects as invalid", async () => {
    claude.queueBeta(Anthropic.APIError.generate(400, { type: "error", error: { type: "invalid_request_error" } }, "bad field xyz", new Headers()));
    const response = await ask();

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: { code: "INTERNAL_ERROR", message: "เกิดข้อผิดพลาดภายในระบบ", retryable: true } });
    expect(JSON.stringify(response.body)).not.toContain("xyz");
  });

  it("returns 503 on unparseable output but logs the billed cost and keeps the question counted", async () => {
    claude.queueBeta(betaMessage({ unexpected: true }, { inputTokens: 2000, outputTokens: 300 }));
    const response = await ask();

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe("LLM_UNAVAILABLE");
    // 2000 × $2 + 300 × $10 per million tokens
    expect(await loggedCosts()).toEqual([
      { model: "claude-sonnet-5-5", input_tokens: 2000, output_tokens: 300, cost_usd: 0.007, status: "not_found" },
    ]);
    const { rows } = await pool.query<{ failed: boolean; cache_key: string | null }>("SELECT failed, cache_key FROM query_logs");
    expect(rows).toEqual([{ failed: true, cache_key: null }]);
    expect(await countQuestionsOnDay(pool, "2026-03-01", VISITOR)).toBe(1);
    expect(await budgetHoldCount()).toBe(0);
    expect((await pool.query("SELECT 1 FROM answer_cache")).rowCount).toBe(0);
  });

  it("settles the budget hold after a successful answer and releases it when the model was never reached", async () => {
    claude.queueBeta(betaMessage({ status: "answered", answer: "ตอบ", citations: [{ source_id: SHIPPING_SOURCE_ID, quote: SHIPPING_QUOTE }] }));
    expect((await ask()).status).toBe(200);
    expect(await budgetHoldCount()).toBe(0);

    claude.queueBeta(new Anthropic.APIConnectionError({ message: "connection reset" }));
    expect((await ask({ order_id: ORDER, question: "ยกเลิกคำสั่งซื้อเองได้ไหมคะ" })).status).toBe(503);
    expect(await budgetHoldCount()).toBe(0);
    expect(await countQuestionsOnDay(pool, "2026-03-01", VISITOR)).toBe(1);
  });
});

describe("budget under concurrency (fake Claude)", () => {
  // 10:00 on 15 Mar 2026 in Bangkok; March has 31 days.
  const midMonth = () => new Date("2026-03-15T03:00:00.000Z");

  it("lets exactly one of two simultaneous questions through when the budget is nearly spent", async () => {
    // Spent earlier this month, not today, so only the monthly budget is in play.
    await insertSpend(0.99, "2026-03-02T03:00:00Z");
    claude.queueBeta(betaMessage({ status: "answered", answer: "ตอบ", citations: [{ source_id: SHIPPING_SOURCE_ID, quote: SHIPPING_QUOTE }] }));
    const options = { clock: midMonth, config: { monthlyBudgetUsd: 1 } };
    const responses = await Promise.all([
      ask(QUESTION, { ...options, ip: "203.0.113.1" }),
      ask({ order_id: ORDER, question: "ยกเลิกคำสั่งซื้อเองได้ไหมคะ" }, { ...options, ip: "203.0.113.2" }),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([200, 429]);
    const blocked = responses.find((response) => response.status === 429);
    expect(blocked?.body.error.code).toBe("BUDGET_EXCEEDED");
    expect(claude.betaRequests).toHaveLength(1);
  });

  it("returns 429 BUDGET_EXCEEDED once this month's spend reaches the budget, but still serves cached answers", async () => {
    const options = { config: { monthlyBudgetUsd: 1 } };
    claude.queueBeta(betaMessage({ status: "answered", answer: "ตอบ", citations: [{ source_id: SHIPPING_SOURCE_ID, quote: SHIPPING_QUOTE }] }));
    expect((await ask(QUESTION, options)).status).toBe(200);
    await insertSpend(1, "2026-02-28T17:00:00Z"); // 00:00 on 1 Mar Bangkok: inside this month

    const blocked = await ask({ order_id: ORDER, question: "ยกเลิกคำสั่งซื้อเองได้ไหมคะ" }, options);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("BUDGET_EXCEEDED");
    expect(blocked.headers["retry-after"]).toBe(String((Date.parse("2026-03-31T17:00:00.000Z") - clock().getTime()) / 1000));
    expect(await countQuestionsOnDay(pool, "2026-03-01", VISITOR)).toBe(1);

    const cached = await ask(QUESTION, options);
    expect(cached.status).toBe(200);
    expect(cached.body.cached).toBe(true);
    expect(claude.betaRequests).toHaveLength(1);
  });

  it("does not count last month's spend against this month's budget", async () => {
    await insertSpend(1, "2026-02-28T16:59:59Z"); // 23:59:59 on 28 Feb Bangkok
    claude.queueBeta(betaMessage({ status: "answered", answer: "ตอบ", citations: [{ source_id: SHIPPING_SOURCE_ID, quote: SHIPPING_QUOTE }] }));
    expect((await ask(QUESTION, { config: { monthlyBudgetUsd: 1 } })).status).toBe(200);
  });

  it("returns 429 DAILY_CAP_REACHED once today's share of the monthly budget is spent", async () => {
    // $3.10 a month over 31 days = $0.10 a day.
    await insertSpend(0.1, "2026-03-15T01:00:00Z");
    const response = await ask(QUESTION, { clock: midMonth, config: { monthlyBudgetUsd: 3.1 } });

    expect(response.status).toBe(429);
    expect(response.body.error.code).toBe("DAILY_CAP_REACHED");
    expect(response.headers["retry-after"]).toBe(String(14 * 60 * 60)); // until 00:00 on 16 Mar Bangkok
    expect(claude.betaRequests).toHaveLength(0);
  });
});
