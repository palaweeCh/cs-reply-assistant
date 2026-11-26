import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { QaCandidate } from "@cs/shared";
import { getIndexVersion } from "../../src/db/app-state.js";
import { createStaticEmbedderRegistry } from "../../src/embeddings/registry.js";
import { createSearchService } from "../../src/search/search-service.js";
import { createTestPool, resetDatabase } from "../helpers/db.js";
import { createFakeEmbedder } from "../helpers/fake-embedder.js";
import { seedFixtures } from "../helpers/seed.js";
import { createTestApp, type TestApp } from "../helpers/test-app.js";
import { TEST_ADMIN_TOKEN } from "../helpers/test-config.js";

const pool = createTestPool();
const AUTH = `Bearer ${TEST_ADMIN_TOKEN}`;
const embedder = createFakeEmbedder("e5-small");
const search = createSearchService(pool, createStaticEmbedderRegistry([embedder]));
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
let elapsedMs = 0;
// Time moves forward 1 ms per reading, so logged rows have a strict order.
const clock = () => new Date(Date.parse("2026-03-01T03:00:00.000Z") + elapsedMs++);
let testApp: TestApp;

async function candidateIdOf(chatId: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>("SELECT id FROM qa_candidates WHERE chat_id = $1", [chatId]);
  return rows[0]!.id;
}

/** Puts chat-0007 back to pending and removes its document, so each test starts from the seeded state. */
async function resetPendingCandidate(): Promise<void> {
  await pool.query(
    "UPDATE qa_candidates SET status = 'pending', review_note = NULL, reviewed_at = NULL WHERE chat_id = 'chat-0007'",
  );
  await pool.query("DELETE FROM documents WHERE source_ref = 'chat:chat-0007'");
}

beforeAll(async () => {
  await resetDatabase(pool);
  await seedFixtures(pool, [embedder]);
  testApp = await createTestApp(pool, { clock });
});

beforeEach(resetPendingCandidate);

afterAll(async () => {
  await resetDatabase(pool);
  await pool.end();
});

describe("GET /api/admin/whoami", () => {
  it.each([
    ["no header", undefined, "visitor"],
    ["a wrong token", "Bearer wrong-token-0123456789", "visitor"],
    ["a malformed header", "Basic abc", "visitor"],
    ["the admin token", AUTH, "admin"],
  ])("answers for %s without erroring", async (_label, header, role) => {
    const call = request(testApp.app).get("/api/admin/whoami");
    const response = await (header ? call.set("Authorization", header) : call);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ role });
  });
});

describe("POST /api/admin/candidates/:id/approve", () => {
  it("requires the admin token: 401 without, 403 when wrong", async () => {
    const id = await candidateIdOf("chat-0007");
    const missing = await request(testApp.app).post(`/api/admin/candidates/${id}/approve`).send({});
    expect(missing.status).toBe(401);
    expect(missing.body).toEqual({ error: { code: "UNAUTHORIZED", message: "ต้องเข้าสู่ระบบผู้ดูแลก่อน", retryable: false } });

    const wrong = await request(testApp.app)
      .post(`/api/admin/candidates/${id}/approve`)
      .set("Authorization", "Bearer wrong-token-0123456789")
      .send({});
    expect(wrong.status).toBe(403);
    expect(wrong.body).toEqual({ error: { code: "FORBIDDEN", message: "ไม่มีสิทธิ์ทำรายการนี้", retryable: false } });
    expect((await pool.query("SELECT status FROM qa_candidates WHERE id = $1", [id])).rows[0]).toEqual({ status: "pending" });
  });

  it("approves a pending candidate, indexes it as shared knowledge, and bumps the index version", async () => {
    const id = await candidateIdOf("chat-0007");
    const versionBefore = await getIndexVersion(pool);
    const response = await request(testApp.app)
      .post(`/api/admin/candidates/${id}/approve`)
      .set("Authorization", AUTH)
      .send({ note: "ถูกต้อง" });

    expect(response.status).toBe(200);
    const candidate = response.body as QaCandidate;
    expect(candidate).toMatchObject({
      id,
      chat_id: "chat-0007",
      channel: "website",
      question: "ยกเลิกคำสั่งซื้อที่ส่งของแล้วได้ไหม",
      answer: "ถ้าสถานะเป็นจัดส่งแล้วจะยกเลิกไม่ได้ค่ะ รับของแล้วขอคืนสินค้าได้ภายใน 7 วันค่ะ",
      status: "approved",
      review_note: "ถูกต้อง",
    });
    expect(candidate.reviewed_at).not.toBeNull();
    expect(await getIndexVersion(pool)).toBe(versionBefore + 1);

    const retrieve = (orderId: string | null) =>
      search.searchChunks({
        question: "ยกเลิกคำสั่งซื้อที่ส่งของแล้วได้ไหม",
        scope: { orderId },
        mode: "hybrid",
        embedder: "e5-small",
        topK: 20,
      });
    const refsFor = async (orderId: string | null) => (await retrieve(orderId)).map((chunk) => chunk.sourceRef);
    // Shared knowledge: found for every order and for a general question.
    expect(await refsFor("BT2610-0001")).toContain("chat:chat-0007");
    expect(await refsFor("BT2610-0003")).toContain("chat:chat-0007");
    expect(await refsFor(null)).toContain("chat:chat-0007");
  });

  it("removes personal data from the review note, which is shown publicly", async () => {
    const id = await candidateIdOf("chat-0007");
    const response = await request(testApp.app)
      .post(`/api/admin/candidates/${id}/reject`)
      .set("Authorization", AUTH)
      .send({ note: "ลูกค้าคุณสมชาย โทร 0891234567 ยืนยันแล้ว" });
    expect(response.body.review_note).toBe("ลูกค้าคุณ[ชื่อ] โทร [เบอร์โทร] ยืนยันแล้ว");
    const { rows } = await pool.query<{ review_note: string }>("SELECT review_note FROM qa_candidates WHERE id = $1", [id]);
    expect(rows[0]?.review_note).toBe("ลูกค้าคุณ[ชื่อ] โทร [เบอร์โทร] ยืนยันแล้ว");
  });

  it("accepts the auth scheme in any case", async () => {
    const id = await candidateIdOf("chat-0007");
    const response = await request(testApp.app)
      .post(`/api/admin/candidates/${id}/reject`)
      .set("Authorization", `bearer ${TEST_ADMIN_TOKEN}`)
      .send({});
    expect(response.status).toBe(200);
    expect((await request(testApp.app).get("/api/admin/whoami").set("Authorization", `BEARER ${TEST_ADMIN_TOKEN}`)).body).toEqual({
      role: "admin",
    });
  });

  it("returns 409 INVALID_STATE for a candidate that is not pending", async () => {
    const id = await candidateIdOf("chat-0004"); // rejected by the seed
    const response = await request(testApp.app).post(`/api/admin/candidates/${id}/approve`).set("Authorization", AUTH).send({});
    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: { code: "INVALID_STATE", message: "รายการนี้ถูกตรวจไปแล้ว", retryable: false } });
    expect((await pool.query("SELECT 1 FROM documents WHERE source_ref = 'chat:chat-0004'")).rowCount).toBe(0);
  });

  it("returns 404 NOT_FOUND for an unknown candidate and 400 for a bad id or body", async () => {
    const unknown = await request(testApp.app).post(`/api/admin/candidates/${UNKNOWN_ID}/approve`).set("Authorization", AUTH).send({});
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe("NOT_FOUND");

    const badId = await request(testApp.app).post("/api/admin/candidates/abc/approve").set("Authorization", AUTH).send({});
    expect(badId.status).toBe(400);

    const id = await candidateIdOf("chat-0007");
    const badBody = await request(testApp.app)
      .post(`/api/admin/candidates/${id}/approve`)
      .set("Authorization", AUTH)
      .send({ note: "ok", status: "approved" });
    expect(badBody.status).toBe(400);
    expect(badBody.body.error).toEqual({ code: "VALIDATION_ERROR", message: "ข้อมูลที่ส่งมาไม่ถูกต้อง: status", retryable: false });
  });
});

describe("POST /api/admin/candidates/:id/reject", () => {
  it("rejects a pending candidate without indexing it, then refuses a second review", async () => {
    const id = await candidateIdOf("chat-0007");
    const response = await request(testApp.app).post(`/api/admin/candidates/${id}/reject`).set("Authorization", AUTH);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id, status: "rejected", review_note: null });
    expect((await pool.query("SELECT 1 FROM documents WHERE source_ref = 'chat:chat-0007'")).rowCount).toBe(0);

    const again = await request(testApp.app).post(`/api/admin/candidates/${id}/reject`).set("Authorization", AUTH).send({});
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("INVALID_STATE");
  });

  it("requires the admin token", async () => {
    const id = await candidateIdOf("chat-0007");
    expect((await request(testApp.app).post(`/api/admin/candidates/${id}/reject`).send({})).status).toBe(401);
  });
});

describe("GET /api/admin/candidates", () => {
  it("filters by status and channel, newest first", async () => {
    const response = await request(testApp.app).get("/api/admin/candidates?status=approved&channel=line");
    expect(response.status).toBe(200);
    expect(response.body.total).toBe(2);
    expect(response.body.items.map((item: QaCandidate) => [item.chat_id, item.channel])).toEqual([
      ["chat-0006", "line"],
      ["chat-0001", "line"],
    ]);
    expect(response.body).toMatchObject({ page: 1, page_size: 20 });
  });

  it("paginates and treats empty filters as absent", async () => {
    const response = await request(testApp.app).get("/api/admin/candidates?status=&channel=&page=2&page_size=3");
    expect(response.body).toMatchObject({ total: 7, page: 2, page_size: 3 });
    expect(response.body.items).toHaveLength(3);
  });

  it("caps page_size at 100", async () => {
    expect((await request(testApp.app).get("/api/admin/candidates?page_size=100")).status).toBe(200);
    const over = await request(testApp.app).get("/api/admin/candidates?page_size=101");
    expect(over.status).toBe(400);
    expect(over.body.error).toEqual({ code: "VALIDATION_ERROR", message: "ข้อมูลที่ส่งมาไม่ถูกต้อง: page_size", retryable: false });
  });

  it("rejects an unknown status and unknown query parameters", async () => {
    expect((await request(testApp.app).get("/api/admin/candidates?status=done")).status).toBe(400);
    expect((await request(testApp.app).get("/api/admin/candidates?sort=asc")).status).toBe(400);
    expect((await request(testApp.app).get("/api/admin/candidates?channel=email")).status).toBe(400);
    expect((await request(testApp.app).get("/api/admin/candidates?office_id=x")).status).toBe(400);
  });
});

describe("GET /api/admin/candidates/:id", () => {
  it("returns the redacted transcript and the redaction summary", async () => {
    const id = await candidateIdOf("chat-0001");
    const response = await request(testApp.app).get(`/api/admin/candidates/${id}`);
    expect(response.status).toBe(200);
    expect(response.body.redactions).toEqual([
      { type: "name", count: 2 },
      { type: "phone", count: 1 },
      { type: "address", count: 1 },
    ]);
    expect(response.body.transcript[0]).toEqual({
      from: "customer",
      text: "สวัสดีค่ะ ดิฉัน[ชื่อ]ค่ะ เพิ่งสั่งของไปแต่กรอกที่อยู่ผิด ต้องแก้ยังไงคะ ที่อยู่ที่ถูกคือ [ที่อยู่] เบอร์ติดต่อ [เบอร์โทร] ค่ะ",
      at: "2026-01-05T09:15:00+07:00",
    });
  });

  it("returns 404 for an unknown candidate", async () => {
    expect((await request(testApp.app).get(`/api/admin/candidates/${UNKNOWN_ID}`)).status).toBe(404);
  });
});

describe("GET /api/admin/documents", () => {
  it("lists shared documents of one type", async () => {
    const response = await request(testApp.app).get("/api/admin/documents?source_type=manual&order_id=shared");
    expect(response.status).toBe(200);
    expect(response.body.total).toBe(7);
    expect(response.body.items[1]).toMatchObject({
      source_ref: "manual:returns#damaged-items",
      source_type: "manual",
      order_id: null,
      title: "นโยบายร้าน › การคืนสินค้าและคืนเงิน › สินค้าเสียหายระหว่างขนส่ง",
      chunk_count: 2,
    });
    const products = await request(testApp.app).get("/api/admin/documents?source_type=product");
    expect(products.body.items.map((item: { source_ref: string }) => item.source_ref)).toEqual([
      "product:p-001",
      "product:p-002",
      "product:p-003",
      "product:p-004",
    ]);
  });

  it("filters by order and title, treating LIKE wildcards literally", async () => {
    const byOrder = await request(testApp.app).get("/api/admin/documents?order_id=BT2610-0003&page_size=100");
    expect(byOrder.body.total).toBe(6); // the order's own sections only
    expect(byOrder.body.items.every((item: { order_id: string }) => item.order_id === "BT2610-0003")).toBe(true);
    const byTitle = await request(testApp.app).get(`/api/admin/documents?q=${encodeURIComponent("ไมโครเวฟ")}`);
    expect(byTitle.body.items.map((item: { source_ref: string }) => item.source_ref)).toEqual(["chat:chat-0002"]);
    expect((await request(testApp.app).get("/api/admin/documents?q=%25")).body.total).toBe(0);
    expect((await request(testApp.app).get("/api/admin/documents?source_type=office")).status).toBe(400);
  });

  it("returns a document with its chunks, and 404 for an unknown id", async () => {
    const list = await request(testApp.app).get(`/api/admin/documents?source_type=faq&q=${encodeURIComponent("คูปอง")}`);
    const { rows } = await pool.query<{ id: string }>("SELECT id FROM documents WHERE source_ref = 'faq:faq-002'");
    const response = await request(testApp.app).get(`/api/admin/documents/${rows[0]!.id}`);
    expect(list.status).toBe(200);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      source_ref: "faq:faq-002",
      order_id: null,
      content:
        "คำถาม: ใช้คูปองส่วนลดแล้วระบบแจ้งว่าใช้ไม่ได้\nคำตอบ: คูปองแต่ละใบมียอดซื้อขั้นต่ำและวันหมดอายุ ดูเงื่อนไขได้ที่หน้า คูปองของฉัน และใช้ได้ 1 ใบต่อคำสั่งซื้อ",
      chunk_count: 1,
    });
    expect(response.body.chunks).toEqual([
      expect.objectContaining({ chunk_index: 0, content: expect.stringMatching(/^คำถามที่พบบ่อย › /) }),
    ]);
    expect((await request(testApp.app).get(`/api/admin/documents/${UNKNOWN_ID}`)).status).toBe(404);
  });
});

describe("GET /api/admin/queries and /api/admin/stats", () => {
  it("lists logged questions newest first with feedback, and reports stats", async () => {
    await pool.query("TRUNCATE feedback, query_logs, usage_daily, answer_cache");
    const asked = await request(testApp.app).post("/api/ask").send({ order_id: "BT2610-0001", question: "ค่าจัดส่งของคำสั่งซื้อนี้กี่บาทคะ" });
    await request(testApp.app).post("/api/ask").send({ order_id: null, question: "รองรับคริปโตไหม" });
    await request(testApp.app).post(`/api/ask/${asked.body.id}/feedback`).send({ rating: 1 });
    // A question from yesterday (Bangkok): counts in the total, not today.
    await pool.query(
      `INSERT INTO query_logs (visitor_hash, order_id, question, status, answer, sources, cached, model, cost_usd, latency_ms, created_at)
       VALUES ('someone', NULL, 'เมื่อวาน', 'answered', 'a', '[]', false, 'claude-sonnet-5-5', 0.0123, 10, '2026-02-28T16:59:59Z')`,
    );

    const queries = await request(testApp.app).get("/api/admin/queries?page_size=10").set("Authorization", AUTH);
    expect(queries.status).toBe(200);
    expect(queries.body.total).toBe(3);
    expect(queries.body.items.map((item: { question: string; status: string; feedback: number | null }) => [item.question, item.status, item.feedback])).toEqual([
      ["รองรับคริปโตไหม", "not_found", null],
      ["ค่าจัดส่งของคำสั่งซื้อนี้กี่บาทคะ", "answered", 1],
      ["เมื่อวาน", "answered", null],
    ]);

    const stats = await request(testApp.app).get("/api/admin/stats");
    expect(stats.status).toBe(200);
    expect(stats.body).toEqual({
      orders: 3,
      documents_by_type: { manual: 7, faq: 4, product: 4, order: 18, chat: 3 },
      chunks: 37,
      candidates_by_status: { pending: 1, approved: 3, rejected: 3 },
      questions_today: 2,
      questions_total: 3,
      not_found_rate: 1 / 3,
      positive_feedback_rate: 1,
      cost_this_month_usd: 0,
      monthly_budget_usd: 5,
    });
  });
});

describe("GET /api/admin/stats and failed calls", () => {
  it("leaves failed calls out of question counts and the not-found rate, but keeps their cost", async () => {
    await pool.query("TRUNCATE feedback, query_logs, usage_daily, answer_cache");
    await request(testApp.app).post("/api/ask").send({ order_id: "BT2610-0001", question: "ค่าจัดส่งของคำสั่งซื้อนี้กี่บาทคะ" });
    // A billed call whose output was unusable: logged for its cost only.
    await pool.query(
      `INSERT INTO query_logs (visitor_hash, order_id, question, status, answer, sources, cached, model, cost_usd, latency_ms,
                               created_at, failed)
       VALUES ('someone', NULL, 'ล้มเหลว', 'not_found', '', '[]', false, 'claude-sonnet-5-5', 0.007, 10, '2026-03-01T03:00:00Z', true)`,
    );

    const stats = await request(testApp.app).get("/api/admin/stats");
    expect(stats.body).toMatchObject({ questions_today: 1, questions_total: 1, not_found_rate: 0, cost_this_month_usd: 0.007 });
  });
});

describe("GET /api/admin/queries question visibility", () => {
  beforeEach(async () => {
    await pool.query("TRUNCATE feedback, query_logs, usage_daily, answer_cache");
    await request(testApp.app).post("/api/ask").send({ order_id: null, question: "รองรับคริปโตไหม" });
  });

  it("shows the redacted question to the admin", async () => {
    const response = await request(testApp.app).get("/api/admin/queries").set("Authorization", AUTH);
    expect(response.body.items.map((item: { question: string | null }) => item.question)).toEqual(["รองรับคริปโตไหม"]);
  });

  it.each([
    ["no token", undefined],
    ["a wrong token", "Bearer wrong-token-0123456789"],
  ])("hides question text from a visitor with %s, without an error", async (_label, header) => {
    const call = request(testApp.app).get("/api/admin/queries");
    const response = await (header ? call.set("Authorization", header) : call);
    expect(response.status).toBe(200);
    expect(response.body.total).toBe(1);
    expect(response.body.items[0]).toMatchObject({ question: null, status: "not_found", cached: false });
  });
});

describe("GET /api/admin/pii-report", () => {
  it("returns the stored report", async () => {
    const response = await request(testApp.app).get("/api/admin/pii-report");
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ chats_scanned: 7, pii_planted: 12, pii_removed: 12, recall: 1, false_positives: 1 });
  });

  it("returns 404 before any seed", async () => {
    const saved = await pool.query("SELECT report FROM pii_report");
    await pool.query("DELETE FROM pii_report");
    const response = await request(testApp.app).get("/api/admin/pii-report");
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
    await pool.query("INSERT INTO pii_report (id, report) VALUES (true, $1)", [saved.rows[0].report]);
  });
});

describe("public reads", () => {
  it("GET /api/health reports provider, embedder, mode and index version", async () => {
    const response = await request(testApp.app).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: "ok",
      llm_provider: "extractive",
      embedder: "e5-small",
      search_mode: "hybrid",
      index_version: await getIndexVersion(pool),
    });
  });

  it("GET /api/orders lists orders newest first with computed totals", async () => {
    const response = await request(testApp.app).get("/api/orders");
    expect(response.body).toEqual([
      { id: "BT2610-0002", channel: "line", status: "awaiting_payment", status_label: "รอชำระเงิน", ordered_at: "2026-10-21T12:10:00.000Z", item_count: 1, total_thb: 340 },
      { id: "BT2610-0001", channel: "website", status: "shipped", status_label: "จัดส่งแล้ว", ordered_at: "2026-10-20T07:32:00.000Z", item_count: 3, total_thb: 790 },
      { id: "BT2610-0003", channel: "marketplace", status: "delivered", status_label: "จัดส่งสำเร็จ", ordered_at: "2026-10-18T02:00:00.000Z", item_count: 1, total_thb: 620 },
    ]);
  });

  it("GET /api/orders/:id returns rendered sections, 404 ORDER_NOT_FOUND when unknown", async () => {
    const response = await request(testApp.app).get("/api/orders/BT2610-0001");
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id: "BT2610-0001", status_label: "จัดส่งแล้ว", total_thb: 790 });
    expect(response.body.sections).toHaveLength(6);
    expect(response.body.sections[3]).toMatchObject({ section_id: "shipping", source_ref: "order:BT2610-0001#shipping" });

    const missing = await request(testApp.app).get("/api/orders/BT2610-9999");
    expect(missing.status).toBe(404);
    expect(missing.body.error).toEqual({ code: "ORDER_NOT_FOUND", message: "ไม่พบคำสั่งซื้อนี้", retryable: false });
    expect((await request(testApp.app).get("/api/orders/bad%20id")).status).toBe(400);
  });

  it("GET /api/suggested-questions serves general and order lists", async () => {
    expect((await request(testApp.app).get("/api/suggested-questions")).body).toEqual({
      order_id: null,
      questions: ["ขอคืนสินค้าได้ภายในกี่วันคะ", "ส่งฟรีเมื่อซื้อครบเท่าไหร่คะ"],
    });
    expect((await request(testApp.app).get("/api/suggested-questions?order_id=BT2610-0002")).body).toEqual({
      order_id: "BT2610-0002",
      questions: ["ต้องชำระเงินภายในวันไหนคะ"],
    });
    expect((await request(testApp.app).get("/api/suggested-questions?order_id=BT2610-0003")).body).toEqual({
      order_id: "BT2610-0003",
      questions: [],
    });
    const unknown = await request(testApp.app).get("/api/suggested-questions?order_id=BT2610-9999");
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe("ORDER_NOT_FOUND");
  });

  it.each([
    "/api/orders?x=1",
    "/api/orders/BT2610-0001?x=1",
    "/api/health?x=1",
    "/api/admin/stats?x=1",
    "/api/admin/eval/runs?x=1",
    "/api/admin/pii-report?x=1",
  ])("rejects unknown query parameters on %s with 400", async (path) => {
    const response = await request(testApp.app).get(path);
    expect(response.status).toBe(400);
    expect(response.body.error).toEqual({ code: "VALIDATION_ERROR", message: "ข้อมูลที่ส่งมาไม่ถูกต้อง: x", retryable: false });
  });

  it("returns a JSON 404 for an unknown route", async () => {
    const response = await request(testApp.app).get("/api/nope");
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: { code: "NOT_FOUND", message: "ไม่พบ API นี้", retryable: false } });
  });
});

describe("admin writes with no ADMIN_TOKEN configured", () => {
  it("refuses every token with 403 and reports visitor", async () => {
    const locked = await createTestApp(pool, { clock, config: { adminToken: null } });
    const id = await candidateIdOf("chat-0007");
    const response = await request(locked.app).post(`/api/admin/candidates/${id}/approve`).set("Authorization", AUTH).send({});
    expect(response.status).toBe(403);
    expect((await request(locked.app).get("/api/admin/whoami").set("Authorization", AUTH)).body).toEqual({ role: "visitor" });
  });
});

describe("CORS", () => {
  it("allows the configured origin and exposes Retry-After to the web", async () => {
    const withCors = await createTestApp(pool, { clock, config: { corsOrigin: "http://localhost:5173" } });
    const response = await request(withCors.app).get("/api/health").set("Origin", "http://localhost:5173");
    expect(response.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    expect(response.headers["access-control-expose-headers"]).toBe("Retry-After");
  });

  it("sends no CORS headers when CORS_ORIGIN is unset", async () => {
    const response = await request(testApp.app).get("/api/health").set("Origin", "http://localhost:5173");
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
