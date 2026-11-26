import { createAppContext } from "./app-context.js";
import { loadConfigFromProcess } from "./config/load-env.js";
import { createApp } from "./http/app.js";

const SHUTDOWN_GRACE_MS = 10_000;

const config = loadConfigFromProcess();
const context = await createAppContext(config);
const { logger } = context;
const server = createApp(context.appDeps).listen(config.port, () => {
  logger.info(
    { port: config.port, llmProvider: config.llmProvider, embedder: config.embedder, searchMode: config.searchMode },
    "server listening",
  );
});

// Load the query embedder now so the first question does not wait for the model.
if (config.searchMode !== "keyword") {
  context.embedders
    .get(config.embedder)
    .embedQuery("warm up")
    .then(() => logger.info({ embedder: config.embedder }, "embedder ready"))
    .catch((error: unknown) => logger.error({ err: error }, "embedder failed to load"));
}

function shutdown(signal: string): void {
  logger.info({ signal }, "shutting down");
  setTimeout(() => process.exit(1), SHUTDOWN_GRACE_MS).unref();
  server.close(() => {
    void context.pool.end().then(() => process.exit(0));
  });
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
