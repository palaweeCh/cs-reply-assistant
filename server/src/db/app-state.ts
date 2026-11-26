import type { Queryable } from "./pool.js";

const INDEX_VERSION_KEY = "index_version";

/** Current knowledge-index version; it changes whenever indexed content changes and keys the answer cache. */
export async function getIndexVersion(queryable: Queryable): Promise<number> {
  const { rows } = await queryable.query<{ value: string }>("SELECT value FROM app_state WHERE key = $1", [INDEX_VERSION_KEY]);
  const row = rows[0];
  if (!row) throw new Error("app_state.index_version is missing; run the migrations");
  return Number(row.value);
}

/** Atomically increments the index version and returns the new value. */
export async function bumpIndexVersion(queryable: Queryable): Promise<number> {
  const { rows } = await queryable.query<{ value: string }>(
    "UPDATE app_state SET value = (value::bigint + 1)::text WHERE key = $1 RETURNING value",
    [INDEX_VERSION_KEY],
  );
  const row = rows[0];
  if (!row) throw new Error("app_state.index_version is missing; run the migrations");
  return Number(row.value);
}
