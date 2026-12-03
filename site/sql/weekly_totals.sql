-- Weekly totals from the Gearlist search log. Totals only: it reads no query text.
-- Covers the seven full UTC days before today.
--   wrangler d1 execute gearlist-search-log --remote --file sql/weekly_totals.sql

SELECT
  tool,
  COUNT(*) AS searches,
  SUM(empty_result) AS empty_results,
  ROUND(1.0 * SUM(empty_result) / COUNT(*), 3) AS empty_rate
FROM search_log
WHERE day >= date('now', '-7 days') AND day < date('now')
GROUP BY tool

UNION ALL

SELECT
  'all tools' AS tool,
  COUNT(*) AS searches,
  COALESCE(SUM(empty_result), 0) AS empty_results,
  CASE WHEN COUNT(*) = 0 THEN 0 ELSE ROUND(1.0 * SUM(empty_result) / COUNT(*), 3) END AS empty_rate
FROM search_log
WHERE day >= date('now', '-7 days') AND day < date('now');
