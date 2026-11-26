import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import type { AppDeps } from "./app-deps.js";
import { burstLimit } from "./burst-limit.js";
import { createErrorHandler, notFoundHandler } from "./error-handler.js";
import { adminRoutes } from "./routes/admin-routes.js";
import { askRoutes } from "./routes/ask-routes.js";
import { healthRoutes } from "./routes/health-routes.js";
import { orderRoutes } from "./routes/order-routes.js";

/** Largest JSON body accepted; a question is at most 500 characters. */
const BODY_LIMIT = "16kb";

/** Builds the Express app. No listening, no global state: tests create one per suite. */
export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", deps.config.trustProxy);
  app.use(helmet());
  if (deps.config.corsOrigin) {
    app.use(
      cors({
        origin: deps.config.corsOrigin,
        allowedHeaders: ["Content-Type", "Authorization"],
        // The web reads Retry-After on 429 responses.
        exposedHeaders: ["Retry-After"],
      }),
    );
  }
  app.use(express.json({ limit: BODY_LIMIT }));
  app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on("finish", () => {
      deps.logger.info(
        { method: req.method, path: req.originalUrl.split("?")[0], status: res.statusCode, ms: Date.now() - startedAt },
        "request",
      );
    });
    next();
  });

  const api = express.Router();
  api.use(burstLimit({ perMinute: deps.config.burstLimitPerMinute, ipHashSalt: deps.config.ipHashSalt, clock: deps.clock }));
  api.use(healthRoutes(deps));
  api.use(orderRoutes(deps));
  api.use(askRoutes(deps));
  api.use(adminRoutes(deps));
  app.use("/api", api);

  app.use(notFoundHandler);
  app.use(createErrorHandler(deps.logger));
  return app;
}
