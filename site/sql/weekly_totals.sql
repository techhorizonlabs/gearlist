-- Weekly totals of successful MCP searches (search_gear and kit_for_task) from the Gearlist
-- search log. Not every Gearlist search: /api/search, the Raft App and refused calls are not
-- logged. Totals only: it reads no query text. Covers the seven full UTC days before today.
--
-- Every row also carries last_purge_utc and oldest_row_age_days. A purge runs daily and deletes
-- rows more than 59 days old, so a last_purge_utc more than a day ago, or an oldest_row_age_days
-- of 60 or more, means a purge was missed: check the cron.
--   wrangler d1 execute gearlist-search-log --remote --file sql/weekly_totals.sql

SELECT
  tool AS successful_mcp_searches,
  COUNT(*) AS searches,
  SUM(empty_result) AS empty_results,
  ROUND(1.0 * SUM(empty_result) / COUNT(*), 3) AS empty_rate,
  (SELECT last_purge_utc FROM search_log_purge WHERE id = 1) AS last_purge_utc,
  (SELECT CAST(julianday('now') - julianday(MIN(day)) AS INTEGER) FROM search_log) AS oldest_row_age_days
FROM search_log
WHERE day >= date('now', '-7 days') AND day < date('now')
GROUP BY tool

UNION ALL

SELECT
  'all successful MCP searches (search_gear and kit_for_task)' AS successful_mcp_searches,
  COUNT(*) AS searches,
  COALESCE(SUM(empty_result), 0) AS empty_results,
  CASE WHEN COUNT(*) = 0 THEN 0 ELSE ROUND(1.0 * SUM(empty_result) / COUNT(*), 3) END AS empty_rate,
  (SELECT last_purge_utc FROM search_log_purge WHERE id = 1) AS last_purge_utc,
  (SELECT CAST(julianday('now') - julianday(MIN(day)) AS INTEGER) FROM search_log) AS oldest_row_age_days
FROM search_log
WHERE day >= date('now', '-7 days') AND day < date('now');
