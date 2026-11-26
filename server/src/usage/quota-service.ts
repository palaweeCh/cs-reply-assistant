import type { Quota } from "@cs/shared";
import type { Pool, Queryable } from "../db/pool.js";
import { withTransaction } from "../db/transaction.js";
import { AppError } from "../errors.js";
import { roundTo } from "../rounding.js";
import {
  bangkokDay,
  bangkokDayStart,
  bangkokMonthStart,
  daysInBangkokMonth,
  nextBangkokMidnight,
  nextBangkokMonthStart,
  secondsUntil,
} from "./bangkok-time.js";
import {
  SITE_COUNTER_KEY,
  cachedAnswerCounterKey,
  countQuestionsOnDay,
  decrementDailyCount,
  deleteBudgetHold,
  incrementDailyCountBelowLimit,
  insertBudgetHold,
  lockBudget,
  sumBudgetHoldsSince,
  sumCostSince,
} from "./usage-repository.js";
import { WARM_CACHE_VISITOR } from "./visitor.js";

export interface QuotaLimits {
  perVisitorPerDay: number;
  /** Cached answers are free but still capped, so nobody can flood the query log. */
  cachedPerVisitorPerDay: number;
  sitePerDay: number;
  monthlyBudgetUsd: number;
}

/** One question counted against today's limits; settle it once its cost is logged, or release it. */
export interface QuotaReservation {
  day: string;
  visitorHash: string;
  /** The budget hold for the estimated cost, or null when the answer model costs nothing. */
  holdId: string | null;
}

/** A hold older than this belongs to a crashed request and no longer counts. */
const BUDGET_HOLD_TTL_MS = 10 * 60 * 1000;
/** Precision of the daily share of the monthly budget. */
const DAILY_BUDGET_DECIMALS = 6;

function retryAtMidnight(now: Date): { retryAfterSeconds: number } {
  return { retryAfterSeconds: secondsUntil(now, nextBangkokMidnight(now)) };
}

/** Today's share of the monthly budget: the month's budget split evenly over its Bangkok days. */
export function dailyBudgetUsd(monthlyBudgetUsd: number, now: Date): number {
  return roundTo(monthlyBudgetUsd / daysInBangkokMonth(now), DAILY_BUDGET_DECIMALS);
}

/**
 * Takes one question from the visitor's and the site's daily allowance and checks the monthly
 * budget and today's share of it, counting the estimated cost of answers still in progress. Runs
 * under the budget lock in one transaction: any refusal rolls every counter back, and an accepted
 * question holds `estimatedCostUsd` until settled or released.
 */
export async function reserveQuestion(
  pool: Pool,
  visitorHash: string,
  limits: QuotaLimits,
  estimatedCostUsd: number,
  now: Date,
): Promise<QuotaReservation> {
  const day = bangkokDay(now);
  return withTransaction(pool, async (transaction) => {
    await lockBudget(transaction);
    const visitorCount = await incrementDailyCountBelowLimit(transaction, day, visitorHash, limits.perVisitorPerDay);
    if (visitorCount === null) {
      throw new AppError(
        "RATE_LIMITED",
        `วันนี้คุณถามครบ ${limits.perVisitorPerDay} คำถามแล้ว ถามได้อีกครั้งหลังเที่ยงคืน (เวลาประเทศไทย)`,
        retryAtMidnight(now),
      );
    }
    const siteCount = await incrementDailyCountBelowLimit(transaction, day, SITE_COUNTER_KEY, limits.sitePerDay);
    if (siteCount === null) {
      throw new AppError(
        "DAILY_CAP_REACHED",
        "วันนี้ระบบตอบคำถามครบตามจำนวนที่กำหนดแล้ว ถามได้อีกครั้งหลังเที่ยงคืน (เวลาประเทศไทย)",
        retryAtMidnight(now),
      );
    }
    // A free answer model (extractive) spends nothing, so no budget can refuse it.
    if (estimatedCostUsd <= 0) return { day, visitorHash, holdId: null };
    await checkBudget(transaction, limits.monthlyBudgetUsd, now);
    const holdId = await insertBudgetHold(transaction, estimatedCostUsd, now);
    return { day, visitorHash, holdId };
  });
}

/**
 * Refuses when the month's spend, or today's share of it, is used up; answers in progress count at
 * their estimate. Spend by `npm run warm-cache` counts against the month only: warming before a
 * demo must not use up the visitors' share of the day.
 */
async function checkBudget(transaction: Queryable, monthlyBudgetUsd: number, now: Date): Promise<void> {
  const inProgress = await sumBudgetHoldsSince(transaction, new Date(now.getTime() - BUDGET_HOLD_TTL_MS));
  const monthSpent = (await sumCostSince(transaction, bangkokMonthStart(now))) + inProgress;
  if (monthSpent >= monthlyBudgetUsd) {
    throw new AppError("BUDGET_EXCEEDED", undefined, {
      retryAfterSeconds: secondsUntil(now, nextBangkokMonthStart(now)),
    });
  }
  const todaySpent = (await sumCostSince(transaction, bangkokDayStart(now), WARM_CACHE_VISITOR)) + inProgress;
  if (todaySpent >= dailyBudgetUsd(monthlyBudgetUsd, now)) {
    throw new AppError(
      "DAILY_CAP_REACHED",
      "วันนี้ใช้งบประมาณของวันครบแล้ว ตอบได้เฉพาะคำถามที่เคยมีคำตอบ ถามใหม่ได้หลังเที่ยงคืน (เวลาประเทศไทย)",
      retryAtMidnight(now),
    );
  }
}

/** Ends the budget hold once the real cost is logged; run in the transaction that logs it. */
export async function settleQuestion(transaction: Queryable, reservation: QuotaReservation): Promise<void> {
  if (reservation.holdId !== null) await deleteBudgetHold(transaction, reservation.holdId);
}

/** Gives a reserved question back (the model was never reached): both counters and the hold. */
export async function releaseQuestion(pool: Pool, reservation: QuotaReservation): Promise<void> {
  await withTransaction(pool, async (transaction) => {
    await decrementDailyCount(transaction, reservation.day, reservation.visitorHash);
    await decrementDailyCount(transaction, reservation.day, SITE_COUNTER_KEY);
    await settleQuestion(transaction, reservation);
  });
}

/** Counts one cached answer for the visitor today; over the cap → RATE_LIMITED. */
export async function countCachedAnswer(pool: Pool, visitorHash: string, limits: QuotaLimits, now: Date): Promise<void> {
  const count = await incrementDailyCountBelowLimit(
    pool,
    bangkokDay(now),
    cachedAnswerCounterKey(visitorHash),
    limits.cachedPerVisitorPerDay,
  );
  if (count === null) {
    throw new AppError(
      "RATE_LIMITED",
      `วันนี้คุณเปิดคำตอบที่เคยถามครบ ${limits.cachedPerVisitorPerDay} ครั้งแล้ว ถามได้อีกครั้งหลังเที่ยงคืน (เวลาประเทศไทย)`,
      retryAtMidnight(now),
    );
  }
}

/** What the visitor can still ask today: the smaller of their own and the site's remainder. */
export async function getQuota(queryable: Queryable, visitorHash: string, limits: QuotaLimits, now: Date): Promise<Quota> {
  const day = bangkokDay(now);
  const visitorUsed = await countQuestionsOnDay(queryable, day, visitorHash);
  const siteUsed = await countQuestionsOnDay(queryable, day, SITE_COUNTER_KEY);
  const remaining = Math.min(limits.perVisitorPerDay - visitorUsed, limits.sitePerDay - siteUsed);
  return {
    remaining_today: Math.max(0, remaining),
    limit_today: limits.perVisitorPerDay,
    resets_at: nextBangkokMidnight(now).toISOString(),
  };
}
