import { Router } from "express";
import { z } from "zod";
import { MIN_QUESTION_CHARS } from "../../answer/answer-service.js";
import { rateAnswer } from "../../answer/feedback-service.js";
import { getQuota } from "../../usage/quota-service.js";
import type { AppDeps } from "../app-deps.js";
import { burstLimit } from "../burst-limit.js";
import { NoQuery, parseInput } from "../validate.js";
import { visitorHashFrom } from "../visitor.js";
import { OrderIdSchema } from "./order-routes.js";

export const MAX_QUESTION_CHARS = 500;
export const MAX_COMMENT_CHARS = 500;

const AskBody = z
  .object({
    order_id: OrderIdSchema.nullable(),
    question: z.string().trim().min(MIN_QUESTION_CHARS).max(MAX_QUESTION_CHARS),
  })
  .strict();
const FeedbackParams = z.object({ queryId: z.uuid() }).strict();
const FeedbackBody = z
  .object({
    rating: z.union([z.literal(1), z.literal(-1)]),
    comment: z.string().trim().max(MAX_COMMENT_CHARS).optional(),
  })
  .strict();

export function askRoutes(deps: AppDeps): Router {
  const router = Router();

  router.get("/quota", async (req, res) => {
    parseInput(NoQuery, req.query);
    const visitorHash = visitorHashFrom(req, deps.config.ipHashSalt);
    res.json(await getQuota(deps.pool, visitorHash, deps.limits, deps.clock()));
  });

  const askBurstLimit = burstLimit({
    perMinute: deps.config.askBurstLimitPerMinute,
    ipHashSalt: deps.config.ipHashSalt,
    clock: deps.clock,
  });

  router.post("/ask", askBurstLimit, async (req, res) => {
    const body = parseInput(AskBody, req.body);
    const visitorHash = visitorHashFrom(req, deps.config.ipHashSalt);
    res.json(await deps.answerService.ask({ orderId: body.order_id, question: body.question }, visitorHash));
  });

  router.post("/ask/:queryId/feedback", async (req, res) => {
    const { queryId } = parseInput(FeedbackParams, req.params);
    const body = parseInput(FeedbackBody, req.body);
    const visitorHash = visitorHashFrom(req, deps.config.ipHashSalt);
    await rateAnswer(deps.pool, queryId, visitorHash, body.rating, body.comment || null);
    res.status(204).end();
  });

  return router;
}
