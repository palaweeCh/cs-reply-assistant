import type { AdminStats } from "@cs/shared";
import { findPositiveFeedbackRate } from "../answer/feedback-repository.js";
import { summarizeQueryLogs } from "../answer/query-log-repository.js";
import { countCandidatesByStatus } from "../chats/candidate-repository.js";
import type { Pool } from "../db/pool.js";
import { countChunks, countDocumentsByType } from "../documents/document-repository.js";
import { countOrders } from "../orders/order-repository.js";
import { bangkokDayStart, bangkokMonthStart } from "../usage/bangkok-time.js";
import { roundUsd } from "../usage/cost.js";
import { sumCostSince } from "../usage/usage-repository.js";

/** Dashboard numbers; "today" and "this month" are Asia/Bangkok calendar periods. */
export async function getAdminStats(pool: Pool, monthlyBudgetUsd: number, now: Date): Promise<AdminStats> {
  const [orders, documentsByType, chunks, candidatesByStatus, questions, positiveRate, monthCost] = await Promise.all([
    countOrders(pool),
    countDocumentsByType(pool),
    countChunks(pool),
    countCandidatesByStatus(pool),
    summarizeQueryLogs(pool, bangkokDayStart(now)),
    findPositiveFeedbackRate(pool),
    sumCostSince(pool, bangkokMonthStart(now)),
  ]);
  return {
    orders,
    documents_by_type: documentsByType,
    chunks,
    candidates_by_status: candidatesByStatus,
    questions_today: questions.since,
    questions_total: questions.total,
    not_found_rate: questions.total === 0 ? 0 : questions.notFound / questions.total,
    positive_feedback_rate: positiveRate,
    cost_this_month_usd: roundUsd(monthCost),
    monthly_budget_usd: monthlyBudgetUsd,
  };
}
