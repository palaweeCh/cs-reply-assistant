import { Router } from "express";
import { z } from "zod";
import type { OrderDetail, SuggestedQuestionsResponse } from "@cs/shared";
import { AppError } from "../../errors.js";
import { findOrder, listOrders } from "../../orders/order-repository.js";
import { renderOrderSections, toOrderSummary } from "../../orders/render-order.js";
import type { AppDeps } from "../app-deps.js";
import { emptyToUndefined } from "../../text-input.js";
import { NoQuery, parseInput } from "../validate.js";

/** Shape check only: an unknown but well-formed order id is a 404, not a 400. */
export const OrderIdSchema = z.string().regex(/^[A-Za-z0-9-]{1,40}$/);
const OrderParams = z.object({ orderId: OrderIdSchema }).strict();
const SuggestedQuestionsQuery = z.object({ order_id: z.preprocess(emptyToUndefined, OrderIdSchema.optional()) }).strict();

const GENERAL_QUESTIONS_KEY = "general";

export function orderRoutes(deps: AppDeps): Router {
  const router = Router();

  router.get("/orders", async (req, res) => {
    parseInput(NoQuery, req.query);
    const orders = await listOrders(deps.pool);
    res.json(orders.map(toOrderSummary));
  });

  router.get("/orders/:orderId", async (req, res) => {
    const { orderId } = parseInput(OrderParams, req.params);
    parseInput(NoQuery, req.query);
    const order = await findOrder(deps.pool, orderId);
    if (!order) throw new AppError("ORDER_NOT_FOUND");
    const body: OrderDetail = { ...toOrderSummary(order), sections: renderOrderSections(order) };
    res.json(body);
  });

  router.get("/suggested-questions", async (req, res) => {
    const query = parseInput(SuggestedQuestionsQuery, req.query);
    const orderId = query.order_id ?? null;
    if (orderId !== null && !(await findOrder(deps.pool, orderId))) throw new AppError("ORDER_NOT_FOUND");
    const body: SuggestedQuestionsResponse = {
      order_id: orderId,
      questions: deps.suggestedQuestions[orderId ?? GENERAL_QUESTIONS_KEY] ?? [],
    };
    res.json(body);
  });

  return router;
}
