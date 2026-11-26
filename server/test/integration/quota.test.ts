import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { AppError } from "../../src/errors.js";
import { reserveQuestion, type QuotaLimits } from "../../src/usage/quota-service.js";
import { WARM_CACHE_VISITOR } from "../../src/usage/visitor.js";
import { createTestPool, resetDatabase } from "../helpers/db.js";

const pool = createTestPool();
const now = new Date("2026-03-15T03:00:00.000Z"); // 10:00 on 15 Mar Bangkok
const limits: QuotaLimits = { perVisitorPerDay: 20, cachedPerVisitorPerDay: 100, sitePerDay: 300, monthlyBudgetUsd: 1 };
const PARALLEL_REQUESTS = 8;

beforeEach(async () => {
  await resetDatabase(pool);
  // Spent earlier this month: $0.01 of the $1 budget is left.
  await pool.query(
    `INSERT INTO query_logs (visitor_hash, order_id, question, status, answer, sources, cached, model, cost_usd, latency_ms, created_at)
     VALUES ('someone', NULL, 'q', 'answered', 'a', '[]', false, 'claude-sonnet-5-5', 0.99, 10, '2026-03-02T03:00:00Z')`,
  );
});

afterAll(async () => {
  await resetDatabase(pool);
  await pool.end();
});

describe("reserveQuestion under concurrency", () => {
  it("lets exactly one of many simultaneous reservations through a nearly spent budget", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: PARALLEL_REQUESTS }, (_unused, index) => reserveQuestion(pool, `visitor-${index}`, limits, 0.05, now)),
    );
    const accepted = results.filter((result) => result.status === "fulfilled");
    const refusedCodes = results.flatMap((result) =>
      result.status === "rejected" && result.reason instanceof AppError ? [result.reason.code] : [],
    );
    expect(accepted).toHaveLength(1);
    expect(refusedCodes).toEqual(new Array(PARALLEL_REQUESTS - 1).fill("BUDGET_EXCEEDED"));
    const { rows } = await pool.query<{ count: number }>("SELECT COUNT(*) AS count FROM budget_holds");
    expect(rows[0]?.count).toBe(1);
  });

  it("rolls the counters back for every refused reservation", async () => {
    await Promise.allSettled(
      Array.from({ length: PARALLEL_REQUESTS }, (_unused, index) => reserveQuestion(pool, `visitor-${index}`, limits, 0.05, now)),
    );
    const { rows } = await pool.query<{ total: number }>(
      "SELECT SUM(count) AS total FROM usage_daily WHERE visitor_hash LIKE 'visitor-%'",
    );
    expect(rows[0]?.total).toBe(1);
  });
});

async function insertSpend(visitorHash: string, costUsd: number, createdAt: string): Promise<void> {
  await pool.query(
    `INSERT INTO query_logs (visitor_hash, order_id, question, status, answer, sources, cached, model, cost_usd, latency_ms, created_at)
     VALUES ($1, NULL, 'q', 'answered', 'a', '[]', false, 'claude-sonnet-5-5', $2, 10, $3)`,
    [visitorHash, costUsd, createdAt],
  );
}

async function refusalCode(reservation: Promise<unknown>): Promise<string | null> {
  try {
    await reservation;
    return null;
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
}

describe("reserveQuestion budget slices", () => {
  // $31 a month over March's 31 days = $1 a day; $0.99 of the month is already spent (beforeEach).
  const monthly31: QuotaLimits = { ...limits, monthlyBudgetUsd: 31 };
  const earlierToday = "2026-03-15T01:00:00Z";

  it("leaves warm-cache spend out of today's slice", async () => {
    await insertSpend(WARM_CACHE_VISITOR, 1, earlierToday);
    expect(await refusalCode(reserveQuestion(pool, "visitor-a", monthly31, 0.05, now))).toBeNull();

    await insertSpend("someone", 1, earlierToday);
    expect(await refusalCode(reserveQuestion(pool, "visitor-b", monthly31, 0.05, now))).toBe("DAILY_CAP_REACHED");
  });

  it("still counts warm-cache spend against the month", async () => {
    await insertSpend(WARM_CACHE_VISITOR, 30.1, "2026-03-10T01:00:00Z");
    expect(await refusalCode(reserveQuestion(pool, "visitor-a", monthly31, 0.05, now))).toBe("BUDGET_EXCEEDED");
  });

  it("never refuses a free answer model on budget, even with a zero budget", async () => {
    const noBudget: QuotaLimits = { ...limits, monthlyBudgetUsd: 0 };
    await expect(reserveQuestion(pool, "visitor-a", noBudget, 0, now)).resolves.toMatchObject({ holdId: null });
    expect(await refusalCode(reserveQuestion(pool, "visitor-b", noBudget, 0.05, now))).toBe("BUDGET_EXCEEDED");
  });
});
