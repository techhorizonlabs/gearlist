-- Schema for the Gearlist search log, the D1 database bound as SEARCH_LOG in site/wrangler.jsonc.
-- site/worker/searchlog.mjs writes one row per search_gear or kit_for_task call.
--
-- No column holds anything about the caller: no IP address, user agent, session id, headers or
-- exact time. The query column is free text and can hold personal details a caller typed, so the
-- log is not anonymous. The daily cron (scheduled() in site/worker/index.mjs) deletes rows whose day is
-- more than 90 days ago, so the query text is gone after 90 days.
--
-- A human applies it once, after creating the database (see site/README.md):
--   wrangler d1 execute gearlist-search-log --remote --file sql/search_log.sql

CREATE TABLE IF NOT EXISTS search_log (
  day TEXT NOT NULL,                                      -- UTC date of the call, YYYY-MM-DD
  hour INTEGER NOT NULL CHECK (hour BETWEEN 0 AND 23),    -- UTC hour of the call
  tool TEXT NOT NULL,                                     -- search_gear or kit_for_task
  query TEXT NOT NULL CHECK (length(query) <= 200),       -- query or task text, trimmed, at most 200 characters
  result_count INTEGER NOT NULL CHECK (result_count >= 0),
  empty_result INTEGER NOT NULL CHECK (empty_result IN (0, 1))
);

-- The daily delete and the weekly totals both select by day.
CREATE INDEX IF NOT EXISTS search_log_day ON search_log (day);
