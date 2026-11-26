import { Router } from "express";
import type { HealthResponse } from "@cs/shared";
import { getIndexVersion } from "../../db/app-state.js";
import type { AppDeps } from "../app-deps.js";
import { NoQuery, parseInput } from "../validate.js";

export function healthRoutes(deps: AppDeps): Router {
  const router = Router();
  router.get("/health", async (req, res) => {
    parseInput(NoQuery, req.query);
    const body: HealthResponse = {
      status: "ok",
      llm_provider: deps.config.llmProvider,
      embedder: deps.config.embedder,
      search_mode: deps.config.searchMode,
      index_version: await getIndexVersion(deps.pool),
    };
    res.json(body);
  });
  return router;
}
