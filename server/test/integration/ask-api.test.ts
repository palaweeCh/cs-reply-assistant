import { createHash } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AskResponse } from "@cs/shared";
import { searchTextOf } from "../../src/answer/answer-service.js";
import { NOT_FOUND_REPLY } from "../../src/answer/not-found-message.js";
import { getIndexVersion } from "../../src/db/app-state.js";
import { REPLY_CLOSING } from "../../src/llm/extractive-answer-model.js";
import { normalizeText } from "../../src/search/tokenizer.js";
import { countQuestionsOnDay, SITE_COUNTER_KEY } from "../../src/usage/usage-repository.js";
import { visitorHashOf } from "../../src/usage/visitor.js";
import { createTestPool, resetDatabase } from "../helpers/db.js";
import { createFakeEmbedder } from "../helpers/fake-embedder.js";
import { indexFixtureKnowledge } from "../helpers/fixtures.js";
import { createTestApp } from "../helpers/test-app.js";
import { testConfig } from "../helpers/test-config.js";

const pool = createTestPool();
const SALT = testConfig().ipHashSalt;
const VISITOR_IP = "198.51.100.7";
const VISITOR = visitorHashOf(SALT, VISITOR_IP);
// An order over the free-shipping threshold: its own shipping fee (free) differs from the general policy (40 บาท).
const ORDER = "BT2610-0001";
const FEE_QUESTION = "ค่าจัดส่งของคำสั่งซื้อนี้กี่บาทคะ";
const FEE_QUOTE = "ค่าจัดส่ง: ส่งฟรี (0 บาท)";
const FEE_ANSWER = `${FEE_QUOTE} ${REPLY_CLOSING}`;
const NOT_FOUND_QUESTION = "ร้านรับชำระเงินเป็นคริปโตไหมคะ";
const NOT_FOUND_CS_NOTE =
  "ไม่พบข้อมูลเรื่องนี้ในฐานความรู้ จึงไม่ตอบเพื่อไม่ให้ข้อมูลคลาดเคลื่อน ควรสอบถามทีมที่ดูแลเรื่องนั้น: " +
  "ทีมการเงินของร้าน (finance@baansabaidee.example), ทีมจัดส่ง (ช่องทาง #cs-shipping ใน Slack ภายใน)";
// 23:00 on 1 Mar 2026 in Bangkok: one hour before the daily reset.
const FIXED_NOW = new Date("2026-03-01T16:00:00.000Z");

const PARALLEL_CACHE_HITS = 8;

let now = FIXED_NOW;
let elapsedMs = 0;
// Time moves forward 1 ms per reading, so logged rows have a strict order.
const clock = () => new Date(now.getTime() + elapsedMs++);

/** POST /api/ask as VISITOR_IP (the test apps trust X-Forwarded-For). */
function ask(app: Parameters<typeof request>[0], body: object, ip = VISITOR_IP) {
  return request(app).post("/api/ask").set("X-Forwarded-For", ip).send(body);
}

async function clearUsage(): Promise<void> {
  await pool.query("TRUNCATE feedback, query_logs, answer_cache, usage_daily");
}

async function queryLogs() {
  const { rows } = await pool.query<{ question: string; status: string; cached: boolean; cost_usd: number; visitor_hash: string }>(
    "SELECT question, status, cached, cost_usd, visitor_hash FROM query_logs ORDER BY created_at, id",
  );
  return rows;
}

beforeAll(async () => {
  await resetDatabase(pool);
  await indexFixtureKnowledge(pool, [createFakeEmbedder("e5-small")]);
});

beforeEach(async () => {
  now = FIXED_NOW;
  elapsedMs = 0;
  await clearUsage();
});

afterAll(async () => {
  await resetDatabase(pool);
  await pool.end();
});

describe("POST /api/ask (extractive provider)", () => {
  it("answers an order question from the order's own data with a verified source", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const response = await ask(app, { order_id: ORDER, question: FEE_QUESTION });

    expect(response.status).toBe(200);
    const body = response.body as AskResponse;
    expect(body).toMatchObject({
      question: FEE_QUESTION,
      status: "answered",
      answer: FEE_ANSWER,
      cs_note: null,
      redactions: [],
      cached: false,
      model: "extractive",
      quota: { remaining_today: 19, limit_today: 20, resets_at: "2026-03-01T17:00:00.000Z" },
    });
    expect(body.sources).toEqual([
      {
        source_ref: "order:BT2610-0001#items",
        source_type: "order",
        title: "คำสั่งซื้อ BT2610-0001 › รายการสินค้าและยอดเงิน",
        order_id: ORDER,
        snippet: expect.stringContaining(FEE_QUOTE),
        quote: FEE_QUOTE,
        verified: true,
      },
    ]);
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await queryLogs()).toEqual([
      { question: FEE_QUESTION, status: "answered", cached: false, cost_usd: 0, visitor_hash: VISITOR },
    ]);
  });

  it("answers a general question from the shop's policies", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const response = await ask(
      app,
      { order_id: null, question: "ยกเลิกคำสั่งซื้อเองได้ไหมคะ" });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("answered");
    expect(response.body.sources.map((source: { source_ref: string }) => source.source_ref)).toEqual([
      "manual:returns#cancel-order",
    ]);
    expect(response.body.answer).toContain("คำสั่งซื้อของฉัน › ยกเลิกคำสั่งซื้อ");
  });

  it("returns not_found as a holding reply for the customer and a CS note naming who to ask", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const response = await ask(app, { order_id: null, question: NOT_FOUND_QUESTION });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: "not_found",
      answer: NOT_FOUND_REPLY,
      cs_note: NOT_FOUND_CS_NOTE,
      sources: [],
      cached: false,
    });
  });

  it("keeps the not_found pair on a cached response", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    await ask(app, { order_id: null, question: NOT_FOUND_QUESTION });
    const repeated = await ask(app, { order_id: null, question: NOT_FOUND_QUESTION }, "198.51.100.99");

    expect(repeated.body).toMatchObject({ status: "not_found", answer: NOT_FOUND_REPLY, cs_note: NOT_FOUND_CS_NOTE, cached: true });
  });

  it("never serves an answer cached in the format before customer replies", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const config = testConfig();
    const indexVersion = await getIndexVersion(pool);
    // The cache key as it was built before ANSWER_FORMAT_VERSION existed.
    const retrieval = { mode: config.searchMode, embedder: config.embedder, topK: config.retrievalTopK };
    const legacyKey = createHash("sha256")
      .update(JSON.stringify([ORDER, normalizeText(FEE_QUESTION), indexVersion, "extractive", retrieval]))
      .digest("hex");
    await pool.query("INSERT INTO answer_cache (cache_key, response, index_version) VALUES ($1, $2, $3)", [
      legacyKey,
      { status: "answered", answer: FEE_QUOTE, sources: [], model: "extractive" },
      indexVersion,
    ]);

    const response = await ask(app, { order_id: ORDER, question: FEE_QUESTION });
    expect(response.body).toMatchObject({ cached: false, answer: FEE_ANSWER });
  });

  it("removes personal data before answering and logs only the redacted question", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const response = await ask(
      app,
      { order_id: ORDER, question: "คุณสมชาย เบอร์ 089-123-4567 ค่าจัดส่งของคำสั่งซื้อนี้กี่บาทคะ" });

    expect(response.status).toBe(200);
    expect(response.body.redactions).toEqual([
      { type: "name", count: 1 },
      { type: "phone", count: 1 },
    ]);
    expect(response.body.question).toBe("คุณ[ชื่อ] เบอร์ [เบอร์โทร] ค่าจัดส่งของคำสั่งซื้อนี้กี่บาทคะ");
    const logs = await queryLogs();
    expect(logs.map((log) => log.question)).toEqual(["คุณ[ชื่อ] เบอร์ [เบอร์โทร] ค่าจัดส่งของคำสั่งซื้อนี้กี่บาทคะ"]);
  });

  it("serves a repeated question from the cache without using quota, logging it once per visitor and day", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const first = await ask(app, { order_id: ORDER, question: FEE_QUESTION });
    const second = await ask(app, { order_id: ORDER, question: `  ${FEE_QUESTION} ` });
    const third = await ask(app, { order_id: ORDER, question: FEE_QUESTION });

    expect(first.body.cached).toBe(false);
    expect(second.status).toBe(200);
    expect(second.body).toMatchObject({ cached: true, status: "answered", answer: FEE_ANSWER, cs_note: null });
    // The visitor's own earlier row is reused, so feedback still works and stats count it once.
    expect(second.body.id).toBe(first.body.id);
    expect(third.body.id).toBe(first.body.id);
    expect(second.body.quota.remaining_today).toBe(19);
    expect(await countQuestionsOnDay(pool, "2026-03-01", VISITOR)).toBe(1);
    expect(await countQuestionsOnDay(pool, "2026-03-01", `cached:${VISITOR}`)).toBe(2);
    expect((await queryLogs()).map((log) => log.cached)).toEqual([false]);

    const otherVisitor = await ask(app, { order_id: ORDER, question: FEE_QUESTION }, "198.51.100.99");
    expect(otherVisitor.body.cached).toBe(true);
    expect(otherVisitor.body.id).not.toBe(first.body.id);
    expect((await queryLogs()).map((log) => log.cached)).toEqual([false, true]);
  });

  it("logs one row when the same visitor repeats a cached question many times at once", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    // Another visitor's question fills the cache, so this visitor has no earlier row to reuse.
    await ask(app, { order_id: ORDER, question: FEE_QUESTION }, "198.51.100.99");
    const responses = await Promise.all(
      Array.from({ length: PARALLEL_CACHE_HITS }, () => ask(app, { order_id: ORDER, question: FEE_QUESTION })),
    );

    expect(responses.map((response) => response.body.cached)).toEqual(new Array(PARALLEL_CACHE_HITS).fill(true));
    expect(new Set(responses.map((response) => response.body.id)).size).toBe(1);
    const visitorRows = (await queryLogs()).filter((log) => log.visitor_hash === VISITOR);
    expect(visitorRows).toHaveLength(1);
  });

  it("logs a cached answer again on the next Bangkok day", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const today = await ask(app, { order_id: ORDER, question: FEE_QUESTION });
    now = new Date("2026-03-01T17:00:00.000Z"); // 00:00 on 2 Mar Bangkok
    elapsedMs = 0;
    const tomorrow = await ask(app, { order_id: ORDER, question: FEE_QUESTION });
    expect(tomorrow.body.cached).toBe(true);
    expect(tomorrow.body.id).not.toBe(today.body.id);
  });

  it("caps cached answers per visitor per day with 429 RATE_LIMITED", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true, askCachedLimitPerVisitorPerDay: 1 } });
    expect((await ask(app, { order_id: ORDER, question: FEE_QUESTION })).body.cached).toBe(false);
    expect((await ask(app, { order_id: ORDER, question: FEE_QUESTION })).body.cached).toBe(true);
    const capped = await ask(app, { order_id: ORDER, question: FEE_QUESTION });
    expect(capped.status).toBe(429);
    expect(capped.headers["retry-after"]).toBe("3600");
    expect(capped.body.error).toEqual({
      code: "RATE_LIMITED",
      message: "วันนี้คุณเปิดคำตอบที่เคยถามครบ 1 ครั้งแล้ว ถามได้อีกครั้งหลังเที่ยงคืน (เวลาประเทศไทย)",
      retryable: true,
    });
  });

  it("cleans hidden characters before redaction, so a zero-width space cannot hide a phone number", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const response = await ask(app, { order_id: ORDER, question: "โทร 089\u200b-123-4567 ค่าจัดส่งกี่บาทคะ" });
    expect(response.body.redactions).toEqual([{ type: "phone", count: 1 }]);
    expect(response.body.question).toBe("โทร [เบอร์โทร] ค่าจัดส่งกี่บาทคะ");
  });

  it("does not share cache entries between orders", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    await ask(app, { order_id: ORDER, question: FEE_QUESTION });
    const other = await ask(
      app,
      { order_id: "BT2610-0002", question: FEE_QUESTION });
    expect(other.body.cached).toBe(false);
    expect(other.body.answer).toBe(
      `ค่าจัดส่ง: 40 บาท ค่าส่งพื้นที่ห่างไกล: 50 บาท ${REPLY_CLOSING}`,
    );
  });
});

describe("POST /api/ask order data over shared policies", () => {
  it("answers with the order's own value when the question also carries a phone number and caller words", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const response = await ask(app, {
      order_id: ORDER,
      question: "ลูกค้าโทรจาก 089-123-4567 ถามว่าค่าจัดส่งของคำสั่งซื้อนี้กี่บาท",
    });

    expect(response.status).toBe(200);
    expect(response.body.question).toBe("ลูกค้าโทรจาก [เบอร์โทร] ถามว่าค่าจัดส่งของคำสั่งซื้อนี้กี่บาท");
    expect(response.body.status).toBe("answered");
    expect(response.body.answer).toContain("ส่งฟรี");
    expect(response.body.answer).not.toContain("40 บาท");
    expect(response.body.sources.map((source: { source_ref: string }) => source.source_ref)).toEqual([
      "order:BT2610-0001#items",
    ]);
  });
});

describe("search and score text", () => {
  it("searches and scores without placeholders, so several redactions do not dilute the question", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const response = await ask(app, {
      order_id: ORDER,
      question: "ส่งจาก a.b@mail.example โทร 089-123-4567 บัญชี 123-4-56789-0 ค่าจัดส่งของคำสั่งซื้อนี้กี่บาท",
    });
    expect(response.body.question).toBe(
      "ส่งจาก [อีเมล] โทร [เบอร์โทร] บัญชี [เลขบัญชี] ค่าจัดส่งของคำสั่งซื้อนี้กี่บาท",
    );
    expect(response.body.status).toBe("answered");
    expect(response.body.sources.map((source: { source_ref: string }) => source.source_ref)).toEqual([
      "order:BT2610-0001#items",
    ]);
  });

  it("uses one function for the text searched in the API and the eval", () => {
    expect(searchTextOf("โทร [เบอร์โทร] ค่าส่ง [ชื่อ] กี่บาท")).toBe("โทร ค่าส่ง กี่บาท");
  });
});

describe("POST /api/ask validation", () => {
  it.each([
    ["an unknown field", { order_id: null, question: "ค่าส่งกี่บาท", extra: 1 }, "ข้อมูลที่ส่งมาไม่ถูกต้อง: extra"],
    ["a question shorter than 2 characters after trim", { order_id: null, question: "  ก  " }, "ข้อมูลที่ส่งมาไม่ถูกต้อง: question"],
    ["a question longer than 500 characters", { order_id: null, question: "ก".repeat(501) }, "ข้อมูลที่ส่งมาไม่ถูกต้อง: question"],
    ["a question of invisible characters only", { order_id: null, question: "\u200b\u200b" }, "ข้อมูลที่ส่งมาไม่ถูกต้อง: question"],
    ["a question under 2 characters once cleaned", { order_id: null, question: "ก\u200b\u00ad" }, "ข้อมูลที่ส่งมาไม่ถูกต้อง: question"],
    ["a numeric order_id", { order_id: 7, question: "ค่าส่งกี่บาท" }, "ข้อมูลที่ส่งมาไม่ถูกต้อง: order_id"],
    ["a missing order_id key", { question: "ค่าส่งกี่บาท" }, "ข้อมูลที่ส่งมาไม่ถูกต้อง: order_id"],
    ["an office_id (the old field)", { office_id: null, order_id: null, question: "ค่าส่งกี่บาท" }, "ข้อมูลที่ส่งมาไม่ถูกต้อง: office_id"],
  ])("rejects %s with 400 VALIDATION_ERROR", async (_label, body, message) => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const response = await ask(app, body);
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: { code: "VALIDATION_ERROR", message, retryable: false } });
  });

  it("rejects malformed JSON with 400 VALIDATION_ERROR", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const response = await request(app).post("/api/ask").set("Content-Type", "application/json").send("{bad json");
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 404 ORDER_NOT_FOUND for an unknown order and uses no quota", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const response = await ask(app, { order_id: "BT2610-9999", question: "ค่าส่งกี่บาท" });
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: { code: "ORDER_NOT_FOUND", message: "ไม่พบคำสั่งซื้อนี้", retryable: false } });
    expect(await countQuestionsOnDay(pool, "2026-03-01", SITE_COUNTER_KEY)).toBe(0);
  });
});

describe("POST /api/ask limits", () => {
  it("returns 429 RATE_LIMITED with Retry-After until Bangkok midnight", async () => {
    const { app } = await createTestApp(pool, { clock, config: { askLimitPerVisitorPerDay: 2, trustProxy: true } });
    for (const question of ["ขอคืนสินค้าได้ภายในกี่วันคะ", "ยกเลิกคำสั่งซื้อเองได้ไหมคะ"]) {
      expect((await ask(app, { order_id: ORDER, question })).status).toBe(200);
    }
    const blocked = await ask(app, { order_id: ORDER, question: "ส่งฟรีเมื่อซื้อครบเท่าไหร่คะ" });

    expect(blocked.status).toBe(429);
    expect(blocked.headers["retry-after"]).toBe("3600");
    expect(blocked.body).toEqual({
      error: {
        code: "RATE_LIMITED",
        message: "วันนี้คุณถามครบ 2 คำถามแล้ว ถามได้อีกครั้งหลังเที่ยงคืน (เวลาประเทศไทย)",
        retryable: true,
      },
    });
    expect(await countQuestionsOnDay(pool, "2026-03-01", SITE_COUNTER_KEY)).toBe(2);
  });

  it("starts a new allowance at 00:00 Bangkok time, not server or UTC midnight", async () => {
    const { app } = await createTestApp(pool, { clock, config: { askLimitPerVisitorPerDay: 1, trustProxy: true } });
    now = new Date("2026-03-01T16:59:59.000Z"); // 23:59:59 Bangkok
    elapsedMs = 0;
    expect((await ask(app, { order_id: ORDER, question: "ขอคืนสินค้าได้ภายในกี่วันคะ" })).status).toBe(200);
    const sameDay = await ask(app, { order_id: ORDER, question: "ยกเลิกคำสั่งซื้อเองได้ไหมคะ" });
    expect(sameDay.status).toBe(429);
    expect(sameDay.headers["retry-after"]).toBe("1");

    now = new Date("2026-03-01T17:00:00.000Z"); // 00:00 on 2 Mar Bangkok, still 1 Mar in UTC
    elapsedMs = 0;
    const nextDay = await ask(app, { order_id: ORDER, question: "ยกเลิกคำสั่งซื้อเองได้ไหมคะ" });
    expect(nextDay.status).toBe(200);
    expect(nextDay.body.quota).toEqual({ remaining_today: 0, limit_today: 1, resets_at: "2026-03-02T17:00:00.000Z" });
  });

  it("returns 429 DAILY_CAP_REACHED when the whole site used today's questions, and rolls the visitor back", async () => {
    const { app } = await createTestApp(pool, { clock, config: { askLimitSitePerDay: 1, trustProxy: true } });
    const firstVisitor = await request(app)
      .post("/api/ask")
      .set("X-Forwarded-For", "203.0.113.10")
      .send({ order_id: ORDER, question: "ขอคืนสินค้าได้ภายในกี่วันคะ" });
    const secondVisitor = await request(app)
      .post("/api/ask")
      .set("X-Forwarded-For", "203.0.113.20")
      .send({ order_id: ORDER, question: "ยกเลิกคำสั่งซื้อเองได้ไหมคะ" });

    expect(firstVisitor.status).toBe(200);
    expect(secondVisitor.status).toBe(429);
    expect(secondVisitor.headers["retry-after"]).toBe("3600");
    expect(secondVisitor.body.error).toEqual({
      code: "DAILY_CAP_REACHED",
      message: "วันนี้ระบบตอบคำถามครบตามจำนวนที่กำหนดแล้ว ถามได้อีกครั้งหลังเที่ยงคืน (เวลาประเทศไทย)",
      retryable: true,
    });
    expect(await countQuestionsOnDay(pool, "2026-03-01", visitorHashOf(SALT, "203.0.113.20"))).toBe(0);
  });

  it("keeps answering with the free extractive model whatever the budget", async () => {
    // Budget checks for a paid model: test/integration/ask-anthropic.test.ts.
    const { app } = await createTestApp(pool, { clock, config: { monthlyBudgetUsd: 0, trustProxy: true } });
    const response = await ask(app, { order_id: ORDER, question: FEE_QUESTION });
    expect(response.status).toBe(200);
    expect(response.body.cached).toBe(false);
  });
});

describe("GET /api/quota", () => {
  it("reports today's remaining questions for the caller", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    await ask(app, { order_id: ORDER, question: FEE_QUESTION });
    const response = await request(app).get("/api/quota").set("X-Forwarded-For", VISITOR_IP);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ remaining_today: 19, limit_today: 20, resets_at: "2026-03-01T17:00:00.000Z" });
  });

  it("rejects unknown query parameters", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const response = await request(app).get("/api/quota?visitor=someone");
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("POST /api/ask/:queryId/feedback", () => {
  async function askAs(app: Parameters<typeof request>[0], ip: string): Promise<string> {
    const response = await request(app)
      .post("/api/ask")
      .set("X-Forwarded-For", ip)
      .send({ order_id: ORDER, question: FEE_QUESTION });
    return response.body.id as string;
  }

  async function feedbackRows() {
    const { rows } = await pool.query<{ rating: number; comment: string | null }>("SELECT rating, comment FROM feedback");
    return rows;
  }

  it("lets the asker rate the answer and overwrite the rating", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const queryId = await askAs(app, "198.51.100.1");

    const first = await request(app)
      .post(`/api/ask/${queryId}/feedback`)
      .set("X-Forwarded-For", "198.51.100.1")
      .send({ rating: 1, comment: "ตรงคำถาม" });
    expect(first.status).toBe(204);
    expect(first.text).toBe("");
    expect(await feedbackRows()).toEqual([{ rating: 1, comment: "ตรงคำถาม" }]);

    const second = await request(app)
      .post(`/api/ask/${queryId}/feedback`)
      .set("X-Forwarded-For", "198.51.100.1")
      .send({ rating: -1 });
    expect(second.status).toBe(204);
    expect(await feedbackRows()).toEqual([{ rating: -1, comment: null }]);
  });

  it("removes personal data from the comment before storing it", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const queryId = await askAs(app, "198.51.100.1");
    const response = await request(app)
      .post(`/api/ask/${queryId}/feedback`)
      .set("X-Forwarded-For", "198.51.100.1")
      .send({ rating: -1, comment: "ไม่ตรง ติดต่อคุณสมชาย 089-123-4567 หรือ a.b@example.com" });
    expect(response.status).toBe(204);
    expect(await feedbackRows()).toEqual([{ rating: -1, comment: "ไม่ตรง ติดต่อคุณ[ชื่อ] [เบอร์โทร] หรือ [อีเมล]" }]);
  });

  it("returns 404 NOT_FOUND to another visitor and for an unknown id", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const queryId = await askAs(app, "198.51.100.1");

    const otherVisitor = await request(app)
      .post(`/api/ask/${queryId}/feedback`)
      .set("X-Forwarded-For", "198.51.100.2")
      .send({ rating: 1 });
    expect(otherVisitor.status).toBe(404);
    expect(otherVisitor.body).toEqual({ error: { code: "NOT_FOUND", message: "ไม่พบคำถามนี้", retryable: false } });

    const unknown = await request(app)
      .post("/api/ask/00000000-0000-4000-8000-000000000000/feedback")
      .set("X-Forwarded-For", "198.51.100.1")
      .send({ rating: 1 });
    expect(unknown.status).toBe(404);
    expect(await feedbackRows()).toEqual([]);
  });

  it.each([
    ["a rating other than 1 or -1", { rating: 5 }],
    ["an unknown field", { rating: 1, stars: 5 }],
    ["a comment over 500 characters", { rating: 1, comment: "ก".repeat(501) }],
  ])("rejects %s with 400", async (_label, body) => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const queryId = await askAs(app, VISITOR_IP);
    const response = await request(app).post(`/api/ask/${queryId}/feedback`).set("X-Forwarded-For", VISITOR_IP).send(body);
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects a malformed query id with 400", async () => {
    const { app } = await createTestApp(pool, { clock, config: { trustProxy: true } });
    const response = await request(app).post("/api/ask/not-a-uuid/feedback").send({ rating: 1 });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("request body limits", () => {
  it("rejects a body over 16kb with 400 VALIDATION_ERROR", async () => {
    const { app } = await createTestApp(pool, { clock });
    const response = await request(app)
      .post("/api/ask")
      .send({ order_id: null, question: "ก".repeat(20_000) });
    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: { code: "VALIDATION_ERROR", message: "ข้อมูลที่ส่งมามีขนาดใหญ่เกินไป", retryable: false },
    });
  });
});
