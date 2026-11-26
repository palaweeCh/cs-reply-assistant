import { parseArgs } from "node:util";
import { createAppContext } from "../app-context.js";
import { loadConfigFromProcess } from "../config/load-env.js";
import { runWarmCache } from "./warm-cache-cli.js";

const { values } = parseArgs({ options: { force: { type: "boolean", default: false } } });
const context = await createAppContext(loadConfigFromProcess());
try {
  await runWarmCache(context, values.force === true, (message) => console.log(`[warm-cache] ${message}`));
} finally {
  await context.pool.end();
}
