import { loadConfigFromProcess } from "../config/load-env.js";
import { runMigrations } from "../db/migrate.js";
import { createPool } from "../db/pool.js";

const config = loadConfigFromProcess();
const pool = createPool(config.databaseUrl);
try {
  const applied = await runMigrations(pool);
  console.log(applied.length > 0 ? `Applied: ${applied.join(", ")}` : "Database is up to date.");
} finally {
  await pool.end();
}
