import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestPool, resetDatabase } from "../helpers/db.js";
import { createTestApp } from "../helpers/test-app.js";

const pool = createTestPool();
let nowMs = Date.parse("2026-03-01T03:00:00.000Z");
const clock = () => new Date(nowMs);

beforeAll(async () => {
  await resetDatabase(pool);
});

afterAll(async () => {
  await resetDatabase(pool);
  await pool.end();
});

describe("burst limits", () => {
  it("limits requests per visitor per minute on every /api route", async () => {
    const { app } = await createTestApp(pool, { clock, config: { burstLimitPerMinute: 2, trustProxy: true } });
    const get = (ip: string) => request(app).get("/api/health").set("X-Forwarded-For", ip);
    expect((await get("203.0.113.1")).status).toBe(200);
    expect((await get("203.0.113.1")).status).toBe(200);
    nowMs += 15_000;
    const blocked = await get("203.0.113.1");
    expect(blocked.status).toBe(429);
    expect(blocked.headers["retry-after"]).toBe("45");
    expect(blocked.body.error).toEqual({
      code: "RATE_LIMITED",
      message: "ส่งคำขอถี่เกินไป กรุณารอสักครู่แล้วลองใหม่",
      retryable: true,
    });
    expect((await get("203.0.113.2")).status).toBe(200);
    nowMs += 45_000;
    expect((await get("203.0.113.1")).status).toBe(200);
  });

  it("limits POST /api/ask more tightly than other routes", async () => {
    const { app } = await createTestApp(pool, { clock, config: { askBurstLimitPerMinute: 1, trustProxy: true } });
    const askBody = { order_id: null, question: "x" }; // invalid on purpose: the limit applies before validation
    const post = () => request(app).post("/api/ask").set("X-Forwarded-For", "203.0.113.3").send(askBody);
    expect((await post()).status).toBe(400);
    expect((await post()).status).toBe(429);
    expect((await request(app).get("/api/health").set("X-Forwarded-For", "203.0.113.3")).status).toBe(200);
  });
});
