import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Pool, Queryable } from "./pool.js";
import { withTransaction } from "./transaction.js";

const MIGRATIONS_DIR = fileURLToPath(new URL("./migrations/", import.meta.url));
const MIGRATION_FILE = /^\d{3}_[a-z0-9_]+\.sql$/;
// Serializes concurrent migrators (two test workers, two deploys) on the same database.
const MIGRATION_LOCK_ID = 727_001;

/** Applies every numbered .sql file not yet recorded in schema_migrations, each in its own transaction. */
export async function runMigrations(pool: Pool, migrationsDir = MIGRATIONS_DIR): Promise<string[]> {
  const files = (await readdir(migrationsDir)).filter((name) => MIGRATION_FILE.test(name)).sort();
  const applied: string[] = [];
  await withTransaction(pool, async (transaction) => {
    await transaction.query("SELECT pg_advisory_xact_lock($1)", [MIGRATION_LOCK_ID]);
    await transaction.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const done = await listAppliedMigrations(transaction);
    for (const file of files) {
      if (done.has(file)) continue;
      const sql = await readFile(path.join(migrationsDir, file), "utf8");
      await transaction.query(sql);
      await transaction.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
      applied.push(file);
    }
  });
  return applied;
}

async function listAppliedMigrations(queryable: Queryable): Promise<Set<string>> {
  const { rows } = await queryable.query<{ name: string }>("SELECT name FROM schema_migrations");
  return new Set(rows.map((row) => row.name));
}
