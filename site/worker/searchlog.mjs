// Search logging for the Gearlist Worker.
//
// What is kept, and why: so Tech Horizon Labs can see which searches find nothing and
// which tools agents use, each successful search_gear or kit_for_task call on the MCP
// server adds one row to the D1 table search_log (schema in site/sql/search_log.sql):
//   day           the UTC date of the call, YYYY-MM-DD
//   hour          the UTC hour of the call, 0 to 23
//   tool          the MCP tool name
//   query         the query or task text as sent, trimmed, cut to MAX_LOGGED_QUERY characters
//   result_count  how many entries the tool returned
//   empty_result  1 when it returned none, else 0
// Nothing that identifies the caller is kept: no IP address, user agent, session id,
// headers, request id or exact time. The query text is free text, so it can hold personal
// details a caller typed. It is not anonymous, which is why it is kept for a short time.
// It is written only to this table: not to console output, error messages or traces.
//
// How long: the limit for every copy is 90 days. D1 Time Travel keeps recoverable copies
// of the database for up to 30 days, and the purge runs once a day, so live rows are
// deleted once they are more than RETENTION_DAYS_LIVE (59) days old. A row is then gone
// from the live table within 60 days and from every Cloudflare recovery copy within 90.
// Each purge records its time in search_log_purge, so the weekly report
// (site/sql/weekly_totals.sql, totals only) shows when a purge was missed.
//
// Logging never changes or slows an answer: the insert runs after the response through
// ctx.waitUntil, every error is swallowed, and without the SEARCH_LOG binding (tests,
// local runs, or before the database is created) nothing is logged.

export const LOGGED_TOOLS = ["search_gear", "kit_for_task"];
export const MAX_LOGGED_QUERY = 200;

// 90 days for every copy, less 30 days of D1 Time Travel, less 1 day between purges.
export const RETENTION_DAYS_TOTAL = 90;
export const TIME_TRAVEL_DAYS = 30;
export const PURGE_INTERVAL_DAYS = 1;
export const RETENTION_DAYS_LIVE = RETENTION_DAYS_TOTAL - TIME_TRAVEL_DAYS - PURGE_INTERVAL_DAYS; // 59
const DAY_MS = 86400000;
const HOUR_MS = 3600000;

export const INSERT_SQL =
  "INSERT INTO search_log (day, hour, tool, query, result_count, empty_result) VALUES (?1, ?2, ?3, ?4, ?5, ?6)";
// A row is stored with the start of its hour. It is deleted when that is more than
// RETENTION_DAYS_LIVE days before the purge: an earlier day, or the cutoff day before the
// cutoff hour (see cutoff()).
export const PURGE_SQL = "DELETE FROM search_log WHERE day < ?1 OR (day = ?1 AND hour < ?2)";
export const PURGE_RECORD_SQL =
  "INSERT INTO search_log_purge (id, last_purge_utc, rows_deleted, cutoff_utc) VALUES (1, ?1, ?2, ?3) " +
  "ON CONFLICT (id) DO UPDATE SET last_purge_utc = excluded.last_purge_utc, " +
  "rows_deleted = excluded.rows_deleted, cutoff_utc = excluded.cutoff_utc";

function database(env) {
  const db = env && env.SEARCH_LOG;
  return db && typeof db.prepare === "function" ? db : null;
}

// What MCP callers are told at discovery, in the server instructions and in the
// descriptions of the two logged tools.
export const LOG_NOTICE =
  "On the Gearlist MCP server, the text of each search_gear and kit_for_task call is stored with the UTC day " +
  "and hour and the number of results, so we can see which searches find nothing. Nothing that identifies the " +
  `caller is stored. The text is deleted from the live table within ${RETENTION_DAYS_LIVE + PURGE_INTERVAL_DAYS} ` +
  "days. Do not put personal or confidential details in a query.";

// The row for one call. Only these six fields are ever written.
export function logRow(tool, query, resultCount, now = new Date()) {
  const iso = now.toISOString();
  const count = Number.isInteger(resultCount) && resultCount >= 0 ? resultCount : 0;
  return {
    day: iso.slice(0, 10),
    hour: now.getUTCHours(),
    tool: String(tool),
    query: String(query ?? "").trim().slice(0, MAX_LOGGED_QUERY),
    result_count: count,
    empty_result: count === 0 ? 1 : 0,
  };
}

// The tool's own answer gives the text and the count: query and count for search_gear,
// task and count for kit_for_task.
export function rowForResult(tool, value, now = new Date()) {
  if (!LOGGED_TOOLS.includes(tool) || !value || typeof value !== "object") return null;
  const text = tool === "kit_for_task" ? value.task : value.query;
  return logRow(tool, text, value.count, now);
}

// Schedules the insert for one tool answer. Returns at once; never throws.
export function logSearch(env, ctx, tool, value, now = new Date()) {
  try {
    const db = database(env);
    if (!db) return;
    const row = rowForResult(tool, value, now);
    if (!row) return;
    const pending = Promise.resolve()
      .then(() =>
        db.prepare(INSERT_SQL)
          .bind(row.day, row.hour, row.tool, row.query, row.result_count, row.empty_result)
          .run(),
      )
      .catch(() => {});
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(pending);
  } catch {
    // Logging is best effort and must never affect the answer.
  }
}

// The cutoff for a purge at `now`: the instant RETENTION_DAYS_LIVE days earlier, as the
// day and the first whole hour at or after it (24 when that is the next day). A row whose
// day and hour start before the cutoff instant is deleted.
export function cutoff(now = new Date()) {
  const at = now.getTime() - RETENTION_DAYS_LIVE * DAY_MS;
  const dayStart = Math.floor(at / DAY_MS) * DAY_MS;
  return {
    instant: new Date(at).toISOString(),
    day: new Date(dayStart).toISOString().slice(0, 10),
    hour: Math.ceil((at - dayStart) / HOUR_MS),
  };
}

// Deletes rows more than RETENTION_DAYS_LIVE days old, then records the purge time.
// Run daily by the cron trigger. Returns what it did, or null when there is no database.
export async function purgeOld(env, now = new Date()) {
  const db = database(env);
  if (!db) return null;
  const c = cutoff(now);
  const result = await db.prepare(PURGE_SQL).bind(c.day, c.hour).run();
  const deleted = (result && result.meta && Number.isInteger(result.meta.changes)) ? result.meta.changes : 0;
  await db.prepare(PURGE_RECORD_SQL).bind(now.toISOString(), deleted, c.instant).run();
  return { cutoff: c, deleted };
}
