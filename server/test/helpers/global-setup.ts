import { runMigrations } from "../../src/db/migrate.js";
import { createPool } from "../../src/db/pool.js";
import { TEST_DATABASE_URL } from "./test-config.js";

/** Rebuilds the test database schema from the migrations once per test run. */
export default async function setup(): Promise<void> {
  const pool = createPool(TEST_DATABASE_URL);
  try {
    await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await runMigrations(pool);
  } finally {
    await pool.end();
  }
}
