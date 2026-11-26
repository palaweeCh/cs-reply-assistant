-- Budget holds for answers in progress, cache-hit de-duplication and failed-call marking.

-- The cache key of the answer a row was served from; a repeat cache hit by the same visitor on the
-- same Bangkok day reuses that row instead of logging a new one.
ALTER TABLE query_logs ADD COLUMN cache_key text;
-- The model was called and billed but its output was unusable; the row carries the cost only.
ALTER TABLE query_logs ADD COLUMN failed boolean NOT NULL DEFAULT false;
CREATE INDEX query_logs_visitor_cache_key_idx ON query_logs (visitor_hash, cache_key, created_at);

-- Estimated cost of answers being generated. Counted against the budget until the real cost is
-- logged, so concurrent questions cannot overshoot it. Rows older than a few minutes are ignored.
CREATE TABLE budget_holds (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  amount_usd numeric(12, 6) NOT NULL CHECK (amount_usd >= 0),
  created_at timestamptz NOT NULL
);
CREATE INDEX budget_holds_created_at_idx ON budget_holds (created_at);
