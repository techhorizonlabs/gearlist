-- Schema for the Gearlist search log, the D1 database bound as SEARCH_LOG (see site/wrangler.jsonc).
-- site/worker/searchlog.mjs writes one row per successful search_gear or kit_for_task call on the
-- MCP server.
--
-- No column holds anything about the caller: no IP address, user agent, session id, headers or
-- exact time. The query column is free text and can hold personal details a caller typed, so the
-- log is not anonymous. The daily cron (scheduled() in site/worker/index.mjs) deletes rows more
-- than 59 days old, so query text is gone from the live table within 60 days and, with D1 Time
-- Travel keeping recovery copies for up to 30 days, from every Cloudflare copy within 90 days.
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
CREATE INDEX IF NOT EXISTS search_log_day ON search_log (day, hour);

-- One row: when the last purge ran, how many rows it deleted and its cutoff. No query text.
-- The weekly report reads it to show a missed purge.
CREATE TABLE IF NOT EXISTS search_log_purge (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_purge_utc TEXT NOT NULL,                           -- ISO 8601 UTC time of the last purge
  rows_deleted INTEGER NOT NULL CHECK (rows_deleted >= 0),
  cutoff_utc TEXT NOT NULL                                -- rows that began before this instant were deleted
);
