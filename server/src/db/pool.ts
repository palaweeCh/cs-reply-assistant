import pg from "pg";

export type Pool = pg.Pool;
export type PoolClient = pg.PoolClient;
/** Anything that can run a query: the pool, or a client inside a transaction. */
export type Queryable = pg.Pool | pg.PoolClient;

// numeric (cost_usd) arrives as a string by default; amounts here fit a double safely.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (value) => Number(value));
// bigint counts (COUNT(*)) stay far below 2^53.
pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number(value));

export function createPool(connectionString: string): Pool {
  return new pg.Pool({ connectionString, max: 10 });
}
