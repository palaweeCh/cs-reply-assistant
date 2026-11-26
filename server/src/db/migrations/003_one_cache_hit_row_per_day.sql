-- One logged cache hit per visitor, cached answer and Bangkok day, enforced by the database: two
-- simultaneous repeat hits by the same visitor would otherwise both find no row and both insert.

-- Drop duplicates logged before this index existed, keeping each day's earliest row.
DELETE FROM query_logs later
 USING query_logs earlier
 WHERE later.cached AND earlier.cached
   AND later.visitor_hash = earlier.visitor_hash
   AND later.cache_key = earlier.cache_key
   AND (later.created_at AT TIME ZONE INTERVAL '+07:00')::date = (earlier.created_at AT TIME ZONE INTERVAL '+07:00')::date
   AND (earlier.created_at, earlier.id) < (later.created_at, later.id);

-- Bangkok is UTC+7 all year (no daylight saving), as in src/usage/bangkok-time.ts.
CREATE UNIQUE INDEX query_logs_cache_hit_per_day_key
    ON query_logs (visitor_hash, cache_key, ((created_at AT TIME ZONE INTERVAL '+07:00')::date))
 WHERE cached;
