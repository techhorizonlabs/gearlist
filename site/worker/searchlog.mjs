// Search logging for the Gearlist Worker.
//
// What is kept, and why: so Tech Horizon Labs can see which searches find nothing and
// which tools agents use, each search_gear or kit_for_task call adds one row to the D1
// table search_log (schema in site/sql/search_log.sql):
//   day           the UTC date of the call, YYYY-MM-DD
//   hour          the UTC hour of the call, 0 to 23
//   tool          the MCP tool name
//   query         the query or task text as sent, trimmed, cut to MAX_LOGGED_QUERY characters
//   result_count  how many entries the tool returned
//   empty_result  1 when it returned none, else 0
// Nothing that identifies the caller is kept: no IP address, user agent, session id,
// headers, request id or exact time. The query text is free text, so it can hold personal
// details a caller typed; it is not anonymous, which is why it is kept for at most 90 days.
// It is written only to this table: not to console output, error messages or traces. Rows are deleted RETENTION_DAYS days after their day
// by the daily cron (scheduled() in index.mjs). Weekly reports are totals only
// (site/sql/weekly_totals.sql).
//
// Logging never changes or slows an answer: the insert runs after the response through
// ctx.waitUntil, every error is swallowed, and without the SEARCH_LOG binding (tests,
// local runs, or before the database is created) nothing is logged.

export const LOGGED_TOOLS = ["search_gear", "kit_for_task"];
export const MAX_LOGGED_QUERY = 200;
export const RETENTION_DAYS = 90;
const DAY_MS = 86400000;

export const INSERT_SQL =
  "INSERT INTO search_log (day, hour, tool, query, result_count, empty_result) VALUES (?1, ?2, ?3, ?4, ?5, ?6)";
export const PURGE_SQL = "DELETE FROM search_log WHERE day < ?1";

function database(env) {
  const db = env && env.SEARCH_LOG;
  return db && typeof db.prepare === "function" ? db : null;
}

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

// The first day kept on `now`: rows with an earlier day are deleted.
export function cutoffDay(now = new Date()) {
  return new Date(now.getTime() - RETENTION_DAYS * DAY_MS).toISOString().slice(0, 10);
}

// Deletes rows older than RETENTION_DAYS. Run daily by the cron trigger.
// Returns the cutoff used, or null when there is no database.
export async function purgeOld(env, now = new Date()) {
  const db = database(env);
  if (!db) return null;
  const cutoff = cutoffDay(now);
  await db.prepare(PURGE_SQL).bind(cutoff).run();
  return cutoff;
}
