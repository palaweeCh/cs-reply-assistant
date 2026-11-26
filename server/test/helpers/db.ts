import { createPool, type Pool } from "../../src/db/pool.js";
import { TEST_DATABASE_URL } from "./test-config.js";

export function createTestPool(): Pool {
  return createPool(TEST_DATABASE_URL);
}

/** Empties every data table (children first via CASCADE) and resets the index version. */
export async function resetDatabase(pool: Pool): Promise<void> {
  await pool.query(
    `TRUNCATE feedback, query_logs, answer_cache, usage_daily, qa_candidates, chats, chunk_embeddings, chunks,
              documents, orders, eval_runs, pii_report, budget_holds CASCADE`,
  );
  await pool.query("UPDATE app_state SET value = '1' WHERE key = 'index_version'");
}
