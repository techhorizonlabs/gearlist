// Tests for the Gearlist Worker, run against its fetch handler with a fake
// ASSETS binding that serves the built site/dist folder.
//
//   python3 build.py && python3 site/build_site.py && node --test site/test/
//
// node:test only. No network access.

import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

import worker, { prefersMarkdown } from "../worker/index.mjs";
import * as workerModule from "../worker/index.mjs";
import {
  CONNECT_NOTE, EARLIEST_ADDED, NOTICE, USAGE_FIELDS, buildCatalog, isDate, parseSearchArgs, parseStackArgs, searchPayload, stackPayload,
} from "../worker/catalog.mjs";
import { MAX_BODY, MODERN_VERSION, SUPPORTED_VERSIONS, runTool } from "../worker/mcp.mjs";
import {
  INSERT_SQL, LOG_NOTICE, MAX_LOGGED_QUERY, PURGE_RECORD_SQL, PURGE_SQL, RETENTION_DAYS_LIVE, cutoff, logRow,
} from "../worker/searchlog.mjs";

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(SITE, "dist");
const ROOT = path.dirname(SITE);
const ORIGIN = "https://gearlist.build";

const TYPES = {
  ".html": "text/html", ".json": "application/json", ".txt": "text/plain", ".md": "text/markdown",
  ".xml": "application/xml", ".svg": "image/svg+xml", ".png": "image/png", ".zip": "application/zip",
};

// Parses the subset of _headers syntax the build writes: path lines, then indented "Name: value" lines.
function parseHeaders(text) {
  const rules = [];
  let current = null;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    if (!/^\s/.test(line)) {
      current = { pattern: line.trim(), headers: [] };
      rules.push(current);
    } else if (current) {
      const i = line.indexOf(":");
      current.headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
    }
  }
  return rules;
}

function matches(pattern, pathname) {
  if (pattern.startsWith("https://")) return false;
  if (pattern.endsWith("/*")) return pathname.startsWith(pattern.slice(0, -1));
  return pattern === pathname;
}

// A stand-in for env.ASSETS. Like the real binding it applies _headers rules
// to what it serves, so the tests can check the Worker keeps them.
function fakeAssets(rules) {
  const calls = [];
  return {
    calls,
    async fetch(input, init) {
      const request = input instanceof Request ? input : new Request(input, init);
      const url = new URL(request.url);
      calls.push(url.pathname);
      let file = decodeURIComponent(url.pathname);
      if (file.endsWith("/")) file += "index.html";
      const full = path.join(DIST, file);
      let body;
      let status = 200;
      try {
        if (!full.startsWith(DIST) || !(await stat(full)).isFile()) throw new Error("not a file");
        body = await readFile(full);
      } catch {
        status = 404;
        body = await readFile(path.join(DIST, "404.html"));
        file = "/404.html";
      }
      const headers = new Headers({ "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
      headers.set("ETag", '"' + createHash("sha256").update(body).digest("hex").slice(0, 16) + '"');
      for (const rule of rules) {
        if (!matches(rule.pattern, url.pathname)) continue;
        for (const [name, value] of rule.headers) {
          if (name.toLowerCase() === "content-type" || !headers.has(name)) headers.set(name, value);
          else headers.set(name, headers.get(name) + ", " + value);
        }
      }
      const inm = request.headers.get("If-None-Match");
      if (status === 200 && inm && inm === headers.get("ETag")) return new Response(null, { status: 304, headers });
      return new Response(request.method === "HEAD" ? null : body, { status, headers });
    },
  };
}

let env;
let records;

before(async () => {
  try {
    await stat(path.join(DIST, "index.md"));
  } catch {
    throw new Error("site/dist is missing or out of date. Run python3 site/build_site.py first.");
  }
  const rules = parseHeaders(await readFile(path.join(DIST, "_headers"), "utf8"));
  env = { ASSETS: fakeAssets(rules) };
  records = JSON.parse(await readFile(path.join(DIST, "resources.json"), "utf8"));
});

function call(pathname, init = {}, testEnv = env) {
  return worker.fetch(new Request(ORIGIN + pathname, init), testEnv);
}

let nextId = 1;

// A legacy (pre 2026-07-28) request: no _meta, optional MCP-Protocol-Version header.
async function legacy(method, params, version = "2025-06-18", extra = {}) {
  const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...extra };
  if (version) headers["MCP-Protocol-Version"] = version;
  const body = { jsonrpc: "2.0", id: nextId++, method };
  if (params !== undefined) body.params = params;
  const res = await call("/mcp", { method: "POST", headers, body: JSON.stringify(body) });
  return { res, json: res.status === 202 ? null : await res.json() };
}

// A modern (2026-07-28) request with the per-request _meta and mirrored headers.
async function modern(method, params = {}, override = {}) {
  const meta = {
    "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
    "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" },
    "io.modelcontextprotocol/clientCapabilities": {},
  };
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": MODERN_VERSION,
    "Mcp-Method": method,
  };
  if (params.name) headers["Mcp-Name"] = params.name;
  Object.assign(headers, override.headers || {});
  for (const [k, v] of Object.entries(headers)) if (v === null) delete headers[k];
  const body = {
    jsonrpc: "2.0",
    id: nextId++,
    method,
    params: { ...params, _meta: override.meta === undefined ? meta : override.meta },
  };
  if (override.meta === null) delete body.params._meta;
  const res = await call("/mcp", { method: "POST", headers, body: JSON.stringify(body) });
  return { res, json: await res.json() };
}

async function tool(name, args) {
  const { res, json } = await legacy("tools/call", { name, arguments: args });
  assert.equal(res.status, 200);
  assert.ok(json.result, JSON.stringify(json));
  return json.result;
}

// Checks a value against the subset of JSON Schema used in the tool output schemas.
function conforms(schema, value, where = "value") {
  if (schema.type === "object") {
    assert.ok(value && typeof value === "object" && !Array.isArray(value), `${where} is an object`);
    for (const key of schema.required || []) assert.ok(key in value, `${where}.${key} is present`);
    for (const [key, sub] of Object.entries(schema.properties || {})) {
      if (key in value) conforms(sub, value[key], `${where}.${key}`);
    }
  } else if (schema.type === "array") {
    assert.ok(Array.isArray(value), `${where} is an array`);
    value.forEach((item, i) => conforms(schema.items, item, `${where}[${i}]`));
  } else if (schema.type === "integer") {
    assert.ok(Number.isInteger(value), `${where} is an integer`);
  } else if (schema.type) {
    assert.equal(typeof value, schema.type, `${where} is a ${schema.type}`);
  }
  if (schema.enum) assert.ok(schema.enum.includes(value), `${where} is one of ${schema.enum}`);
}

function assertNotice(result) {
  assert.equal(result.content[0].type, "text");
  assert.match(result.content[0].text, /documentation-checked only/);
  assert.match(result.content[0].text, /unless a human authorises it/);
}

describe("MCP lifecycle (legacy handshake)", () => {
  test("initialize echoes a supported version and describes the server", async () => {
    const { res, json } = await legacy("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    }, null);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Content-Type"), "application/json; charset=utf-8");
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
    assert.equal(res.headers.get("Mcp-Session-Id"), null, "stateless: no session id");
    assert.equal(json.result.protocolVersion, "2025-06-18");
    assert.deepEqual(json.result.capabilities, { tools: {} });
    assert.equal(json.result.serverInfo.name, "gearlist");
    assert.match(json.result.instructions, new RegExp(`${records.resources.length} source-checked`));
    assert.match(json.result.instructions, /not installed, tested or security audited/);
  });

  test("initialize with an unknown version offers the newest legacy version", async () => {
    const { json } = await legacy("initialize", { protocolVersion: "2024-01-01", capabilities: {} }, null);
    assert.equal(json.result.protocolVersion, "2025-11-25");
  });

  test("notifications get 202 with no body", async () => {
    const res = await call("/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", "MCP-Protocol-Version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    });
    assert.equal(res.status, 202);
    assert.equal(await res.text(), "");
  });

  test("a notification with a mismatched or unsupported version is refused", async () => {
    const send = (version, meta) =>
      call("/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json", "MCP-Protocol-Version": version },
        body: JSON.stringify({
          jsonrpc: "2.0",
          method: "notifications/cancelled",
          params: { _meta: { "io.modelcontextprotocol/protocolVersion": meta } },
        }),
      });
    const mismatch = await send("2025-11-25", MODERN_VERSION);
    assert.equal(mismatch.status, 400);
    assert.equal((await mismatch.json()).error.code, -32020);
    const unknown = await send("2099-01-01", "2099-01-01");
    assert.equal(unknown.status, 400);
    assert.equal((await unknown.json()).error.code, -32022);
    assert.equal((await send(MODERN_VERSION, MODERN_VERSION)).status, 202);
  });

  test("ping returns an empty result", async () => {
    const { json } = await legacy("ping");
    assert.deepEqual(json.result, {});
  });

  test("a request without the version header is served as 2025-03-26", async () => {
    const { res, json } = await legacy("tools/list", undefined, null);
    assert.equal(res.status, 200);
    assert.equal(json.result.tools.length, 6);
  });
});

describe("tools/list", () => {
  test("lists six read-only tools in a fixed order, kit_for_task first", async () => {
    const { json } = await legacy("tools/list");
    const tools = json.result.tools;
    assert.deepEqual(
      tools.map((t) => t.name),
      ["kit_for_task", "search_gear", "get_gear", "list_categories", "list_skills", "recommend_stack"],
    );
    for (const t of tools) {
      assert.equal(t.annotations.readOnlyHint, true);
      assert.equal(t.annotations.destructiveHint, false);
      assert.equal(t.inputSchema.type, "object");
      assert.equal(t.outputSchema.type, "object");
      assert.ok(t.description.length > 20);
    }
    const kitTool = tools[0];
    assert.match(kitTool.description, /^Call this first\./, "kit_for_task says it is the first call");
    assert.match(kitTool.description, /in front of search_gear and get_gear/);
    assert.deepEqual(kitTool.inputSchema.required, ["task"]);
    assert.equal(kitTool.inputSchema.properties.task.maxLength, 200);
    assert.equal(kitTool.inputSchema.properties.limit.maximum, 10);
    assert.equal(kitTool.inputSchema.properties.limit.default, 5);
    assert.deepEqual(kitTool.inputSchema.properties.category.enum, [...new Set(records.resources.map((e) => e.category))]);
    assert.equal(kitTool.inputSchema.additionalProperties, false);
    const search = tools[1].inputSchema;
    assert.deepEqual(search.required, ["query"]);
    assert.equal(search.properties.limit.maximum, 50);
    assert.equal(search.properties.limit.default, 10);
    const categories = [...new Set(records.resources.map((e) => e.category))];
    assert.deepEqual(search.properties.category.enum, categories);
    assert.equal(search.properties.updated_since.type, "string");
    assert.match(search.properties.updated_since.description, /source_checked/);
    assert.match(search.properties.updated_since.description, /added/);
    assert.match(tools[1].description, /source_checked or added date is on or after/);
    assert.equal(tools[1].inputSchema.additionalProperties, false);
    const stack = tools[5];
    assert.deepEqual(stack.inputSchema.required, ["job"]);
    assert.equal(stack.inputSchema.properties.limit.maximum, 10);
    assert.equal(stack.inputSchema.properties.limit.default, 6);
    assert.equal(stack.inputSchema.additionalProperties, false);
    assert.match(stack.description, /Matches are on words, so check each entry suits the job before suggesting it\.$/, "recommend_stack says it matches words, so the agent checks fit");
    assert.equal(json.result.resultType, undefined, "legacy results carry no modern fields");
  });

  test("a cursor is refused because there is one page", async () => {
    const { json } = await legacy("tools/list", { cursor: "abc" });
    assert.equal(json.error.code, -32602);
  });
});

describe("tools/call", () => {
  test("search_gear returns matching entries with every field and the notice", async () => {
    const list = (await legacy("tools/list")).json.result.tools;
    const result = await tool("search_gear", { query: "browser" });
    assert.equal(result.isError, false);
    assertNotice(result);
    const data = result.structuredContent;
    conforms(list[1].outputSchema, data, "search_gear");
    assert.deepEqual(JSON.parse(result.content[1].text), data, "text block is the serialised structured content");
    assert.equal(data.notice, NOTICE);
    assert.equal(data.match, "all");
    assert.ok(data.count > 0 && data.count <= 10, "default limit is 10");
    for (const e of data.results) {
      for (const key of ["id", "name", "category", "url", "description", "for_whom", "access_notes", "source_url", "source_checked"]) {
        assert.equal(typeof e[key], "string", key);
      }
      const text = [e.name, e.id, e.category, e.description, e.for_whom, e.access_notes].join(" ").toLowerCase();
      assert.ok(text.includes("browser"), `${e.id} matches the query`);
    }
  });

  test("search_gear ranks a name match first", async () => {
    const target = records.resources.find((e) => e.id === "playwright-mcp") || records.resources[0];
    const data = (await tool("search_gear", { query: target.name })).structuredContent;
    assert.equal(data.results[0].id, target.id);
  });

  test("search_gear filters by category and honours limit", async () => {
    const data = (await tool("search_gear", { query: "", category: "MCP and integrations", limit: 50 })).structuredContent;
    const expected = records.resources.filter((e) => e.category === "MCP and integrations").length;
    assert.equal(data.total_matches, expected);
    assert.equal(data.count, Math.min(50, expected));
    assert.ok(data.results.every((e) => e.category === "MCP and integrations"));
    const slugged = (await tool("search_gear", { query: "", category: "mcp-and-integrations", limit: 3 })).structuredContent;
    assert.equal(slugged.count, 3);
    assert.equal(slugged.category, "MCP and integrations");
  });

  test("search_gear falls back to partial matches", async () => {
    const data = (await tool("search_gear", { query: "browser zzqqxxnotaword" })).structuredContent;
    assert.equal(data.match, "partial");
    assert.ok(data.count > 0);
    const none = (await tool("search_gear", { query: "zzqqxxnotaword" })).structuredContent;
    assert.equal(none.match, "none");
    assert.equal(none.count, 0);
  });

  test("search_gear lists full matches before partial ones", async () => {
    const data = (await tool("search_gear", { query: "browser automation", limit: 50 })).structuredContent;
    assert.ok(data.full_matches >= 1 && data.full_matches < data.count);
    const words = (e) => [e.name, e.id, e.category, e.description, e.for_whom, e.access_notes].join(" ").toLowerCase();
    const full = data.results.slice(0, data.full_matches);
    assert.ok(full.every((e) => words(e).includes("brows") && words(e).includes("autom")));
  });

  test("search_gear ignores common words and matches word forms", async () => {
    const plain = (await tool("search_gear", { query: "send email", limit: 50 })).structuredContent;
    const chatty = (await tool("search_gear", { query: "find me a tool to send emails", limit: 50 })).structuredContent;
    assert.deepEqual(chatty.results.map((e) => e.id), plain.results.map((e) => e.id));
    const one = (await tool("search_gear", { query: "website scraper", limit: 50 })).structuredContent;
    const other = (await tool("search_gear", { query: "websites scraping", limit: 50 })).structuredContent;
    assert.deepEqual(other.results.map((e) => e.id), one.results.map((e) => e.id));
  });

  for (const [label, args, pattern] of [
    ["a limit above 50", { query: "mcp", limit: 51 }, /limit must be a whole number from 1 to 50/],
    ["a fractional limit", { query: "mcp", limit: 2.5 }, /limit must be/],
    ["a non-string query", { query: 42 }, /query must be a string/],
    ["an overlong query", { query: "x".repeat(201) }, /200 characters or fewer/],
    ["an unknown category", { query: "mcp", category: "Toasters" }, /Unknown category: Toasters\. Use one of: Agent tools/],
    ["an unknown argument", { query: "mcp", sort: "name" }, /Unknown argument: sort/],
    ["an empty query with no category", { query: "  " }, /Give a query, a category or an updated_since date/],
    ["an updated_since in another format", { query: "mcp", updated_since: "2026/11/01" }, /updated_since must be a real date written YYYY-MM-DD/],
    ["an updated_since that is not a real date", { query: "mcp", updated_since: "2026-02-30" }, /updated_since must be a real date/],
    ["an updated_since month 13", { query: "mcp", updated_since: "2026-13-01" }, /updated_since must be a real date/],
    ["an updated_since in words", { query: "mcp", updated_since: "last week" }, /updated_since must be a real date/],
    ["an updated_since as a number", { query: "mcp", updated_since: 20261101 }, /updated_since must be a real date/],
    ["an updated_since with a time", { query: "mcp", updated_since: "2026-11-01T00:00:00Z" }, /updated_since must be a real date/],
  ]) {
    test(`search_gear reports ${label} as a tool error`, async () => {
      const result = await tool("search_gear", args);
      assert.equal(result.isError, true);
      assert.match(result.content[0].text, pattern);
      assert.match(result.content[0].text, /documentation-checked only/);
    });
  }

  test("updated_since accepts any real date with a four-digit year", () => {
    for (const good of ["0099-12-31", "0001-01-01", "2028-02-29", "2000-02-29", "9999-12-31"]) assert.equal(isDate(good), true, good);
    for (const bad of ["0099-02-29", "1900-02-29", "2026-02-29", "2026-04-31", "0000-00-00", "2026-00-10", "99-12-31"]) {
      assert.equal(isDate(bad), false, bad);
    }
  });

  test("search_gear updated_since keeps entries checked or added on or after the date", async () => {
    const since = "2026-11-14";
    const fresh = (e) => e.source_checked >= since || e.added >= since;
    const expected = records.resources.filter(fresh);
    assert.ok(expected.length > 0 && expected.length < records.resources.length, "the date splits the catalog");
    const data = (await tool("search_gear", { query: "", updated_since: since, limit: 50 })).structuredContent;
    assert.equal(data.updated_since, since);
    assert.equal(data.total_matches, expected.length);
    assert.deepEqual(data.results.map((e) => e.id), expected.slice(0, 50).map((e) => e.id), "catalog order with no query");
    // An entry passes on either field: one checked again since it was added, and one added since.
    const byChecked = records.resources.filter((e) => e.source_checked >= "2026-11-07" && e.added < "2026-11-07");
    const byAdded = records.resources.filter((e) => e.added >= "2026-11-07" && e.source_checked < "2026-11-07");
    const all = (await tool("search_gear", { query: "", updated_since: "2026-11-07", limit: 50 })).structuredContent;
    assert.equal(all.total_matches, records.resources.filter((e) => e.source_checked >= "2026-11-07" || e.added >= "2026-11-07").length);
    assert.ok(byChecked.length + byAdded.length > 0, "the catalog has entries that pass on one field only");
    // With a query, the filter narrows the same ranking.
    const plain = (await tool("search_gear", { query: "mcp server", limit: 50 })).structuredContent;
    const recent = (await tool("search_gear", { query: "mcp server", updated_since: "2026-11-06", limit: 50 })).structuredContent;
    assert.ok(recent.results.length > 0);
    assert.ok(recent.results.every((e) => e.source_checked >= "2026-11-06" || e.added >= "2026-11-06"));
    // The recent entries in the unfiltered top 50 come first, in the same order.
    const kept = plain.results.filter((e) => e.source_checked >= "2026-11-06" || e.added >= "2026-11-06").map((e) => e.id);
    assert.ok(kept.length > 0);
    assert.deepEqual(recent.results.map((e) => e.id).slice(0, kept.length), kept);
    // With a category too.
    const cat = (await tool("search_gear", { query: "", category: "Agent tools", updated_since: since, limit: 50 })).structuredContent;
    assert.ok(cat.results.every((e) => e.category === "Agent tools" && fresh(e)));
    // A date after every entry returns nothing, honestly.
    const none = (await tool("search_gear", { query: "", updated_since: "2099-01-01" })).structuredContent;
    assert.equal(none.match, "none");
    assert.equal(none.count, 0);
    // Without updated_since the payload has no updated_since field; an empty string means none.
    assert.equal("updated_since" in (await tool("search_gear", { query: "browser" })).structuredContent, false);
    const blank = (await tool("search_gear", { query: "browser", updated_since: "" })).structuredContent;
    assert.equal("updated_since" in blank, false);
  });

  test("get_gear returns one entry", async () => {
    const list = (await legacy("tools/list")).json.result.tools;
    const want = records.resources[0];
    const result = await tool("get_gear", { id: want.id });
    assert.equal(result.isError, false);
    assertNotice(result);
    conforms(list[2].outputSchema, result.structuredContent, "get_gear");
    assert.deepEqual(result.structuredContent.entry, want);
  });

  test("get_gear shows what was checked, copied from the entry's own fields", async () => {
    const list = (await legacy("tools/list")).json.result.tools;
    for (const want of records.resources) {
      const data = (await tool("get_gear", { id: want.id })).structuredContent;
      conforms(list[2].outputSchema, data, `get_gear ${want.id}`);
      const expected = {};
      for (const key of ["source_checked", "source_url", "verification", "access_notes", "licence"]) {
        if (typeof want[key] === "string" && want[key].trim()) expected[key] = want[key];
      }
      assert.deepEqual(data.checked, expected, want.id);
      assert.deepEqual(Object.keys(data.checked), Object.keys(expected), `${want.id} keeps the field order`);
    }
  });

  test("get_gear leaves out checked fields an entry does not have and never says unknown", async () => {
    // A two-entry catalog served by its own fake ASSETS: one entry has a licence and no
    // verification, the other has an empty verification.
    const base = {
      category: "Agent tools", description: "A test entry.", for_whom: "Tests.", access_notes: "None beyond a clone.",
      source_checked: "2026-11-07", added: "2026-11-07", thl_project: false,
    };
    const fixture = {
      updated: "2026-11-07",
      resources: [
        { ...base, id: "with-licence", name: "With licence", url: "https://example.com/a", source_url: "https://example.com/a/docs", licence: "MIT" },
        { ...base, id: "no-check-scope", name: "No check scope", url: "https://example.com/b", source_url: "https://example.com/b/docs", verification: "" },
      ],
    };
    const assets = {
      async fetch(input) {
        const { pathname } = new URL(input instanceof Request ? input.url : input);
        if (pathname === "/resources.json") return Response.json(fixture);
        if (pathname === "/.well-known/agent-skills/index.json") return Response.json({ skills: [] });
        return new Response("not found", { status: 404 });
      },
    };
    const ask = async (id) => {
      const res = await call("/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_gear", arguments: { id } } }),
      }, { ASSETS: assets });
      return (await res.json()).result;
    };
    const a = await ask("with-licence");
    assert.deepEqual(a.structuredContent.checked, {
      source_checked: "2026-11-07", source_url: "https://example.com/a/docs", access_notes: "None beyond a clone.", licence: "MIT",
    });
    assert.equal(a.structuredContent.entry.licence, "MIT");
    assert.equal(a.structuredContent.entry.added, "2026-11-07");
    assert.equal("added" in a.structuredContent.checked, false, "added is an entry fact and stays out of checked");
    const b = await ask("no-check-scope");
    assert.deepEqual(Object.keys(b.structuredContent.checked), ["source_checked", "source_url", "access_notes"]);
    assert.equal("licence" in b.structuredContent.entry, false);
    for (const r of [a, b]) assert.doesNotMatch(r.content[1].text, /unknown/i);
  });

  test("get_gear explains an unknown id and suggests close ones", async () => {
    const result = await tool("get_gear", { id: "playwright" });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /No Gearlist entry has the id "playwright"\. Close matches: /);
    const missing = await tool("get_gear", {});
    assert.equal(missing.isError, true);
    assert.match(missing.content[0].text, /id must be a non-empty string/);
  });

  test("list_categories counts every entry", async () => {
    const list = (await legacy("tools/list")).json.result.tools;
    const result = await tool("list_categories", {});
    assertNotice(result);
    const data = result.structuredContent;
    conforms(list[3].outputSchema, data, "list_categories");
    assert.equal(data.total_entries, records.resources.length);
    assert.equal(data.categories.reduce((n, c) => n + c.count, 0), records.resources.length);
    assert.equal(data.catalog_updated, records.updated);
  });

  test("list_skills lists the repository skills with install commands", async () => {
    const list = (await legacy("tools/list")).json.result.tools;
    const result = await tool("list_skills", {});
    assertNotice(result);
    const data = result.structuredContent;
    conforms(list[4].outputSchema, data, "list_skills");
    const folders = (await readdir(path.join(ROOT, "skills"), { withFileTypes: true }))
      .filter((d) => d.isDirectory()).map((d) => d.name).sort();
    assert.deepEqual(data.skills.map((s) => s.name), folders);
    assert.equal(data.install_all, "npx skills add techhorizonlabs/gearlist");
    for (const s of data.skills) {
      assert.equal(s.install, `npx skills add techhorizonlabs/gearlist --skill ${s.name}`);
      assert.ok(s.artifact_url.startsWith("https://gearlist.build/.well-known/agent-skills/"));
    }
    assert.ok(data.skills.some((s) => s.includes_scripts), "the YouTube skills ship scripts");
    for (const name of ["au-business-check", "asic-registers", "abn-lookup", "company-check",
      "uk-companies-house", "us-sec-edgar", "nz-companies-office", "nvidia-api-catalog"]) {
      assert.ok(data.skills.find((s) => s.name === name)?.includes_scripts, `${name} ships its script`);
    }
  });

  test("list tools reject arguments", async () => {
    const result = await tool("list_categories", { verbose: true });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /takes no arguments/);
  });

  test("an unknown tool is a protocol error", async () => {
    const { json } = await legacy("tools/call", { name: "delete_everything", arguments: {} });
    assert.equal(json.error.code, -32602);
    assert.match(json.error.message, /Unknown tool: delete_everything/);
  });

  test("a missing tool name or non-object arguments is a protocol error", async () => {
    assert.equal((await legacy("tools/call", { arguments: {} })).json.error.code, -32602);
    assert.equal((await legacy("tools/call", { name: "search_gear", arguments: [1] })).json.error.code, -32602);
  });
});

describe("recommend_stack", () => {
  const stack = async (args) => {
    const result = await tool("recommend_stack", args);
    assert.equal(result.isError, false, JSON.stringify(result.content));
    return result;
  };

  // Every item must be a real entry, with its fields copied as written and its quotes
  // taken word for word from the field they name.
  function checkItems(data) {
    const ids = new Set();
    for (const item of data.items) {
      const e = records.resources.find((r) => r.id === item.id);
      assert.ok(e, `${item.id} is a Gearlist entry`);
      assert.ok(!ids.has(item.id), `${item.id} is listed once`);
      ids.add(item.id);
      assert.equal(item.name, e.name);
      assert.equal(item.group, e.category);
      assert.equal(item.url, e.url);
      assert.equal(item.access_notes, e.access_notes);
      assert.equal(item.source_url, e.source_url);
      assert.equal(item.source_checked, e.source_checked);
      assert.ok(item.why_it_fits.length >= 1, `${item.id} says why it fits`);
      for (const why of item.why_it_fits) {
        const text = String(e[why.field]);
        assert.ok(text.includes(why.quote), `${item.id} ${why.field} quote is copied from the entry`);
        assert.ok(why.quote.length <= 200, `${item.id} ${why.field} quote is short`);
        assert.ok(why.words.length >= 1);
        for (const word of why.words) assert.ok(text.includes(word), `${item.id} ${why.field} has the word ${word}`);
        assert.ok(why.words.some((w) => why.quote.includes(w)), `${item.id} ${why.field} quote holds a matched word`);
      }
    }
  }

  for (const [job, expected] of [
    ["review my code for security risks", ["node9", "ecc", "orchestkit"]],
    ["research a YouTube creator", ["vidiq-mcp", "youtube-js", "noxinfluencer-api"]],
    ["test my web app in a real browser", ["agent-tars", "oz-skills"]],
  ]) {
    test(`"${job}" returns real entries from at least three groups`, async () => {
      const list = (await legacy("tools/list")).json.result.tools;
      const result = await stack({ job });
      assertNotice(result);
      const data = result.structuredContent;
      conforms(list[5].outputSchema, data, "recommend_stack");
      assert.deepEqual(JSON.parse(result.content[1].text), data, "text block is the serialised structured content");
      assert.equal(data.job, job);
      assert.equal(data.match, "found");
      assert.ok(data.count >= 3 && data.count <= 6, `default limit is 6, got ${data.count}`);
      assert.equal(data.count, data.items.length);
      checkItems(data);
      const ids = data.items.map((i) => i.id);
      for (const id of expected) assert.ok(ids.includes(id), `${job}: expected ${id}, got ${ids.join(", ")}`);
      const groups = new Set(data.items.map((i) => i.group));
      assert.ok(groups.size >= 3, `${job}: ${[...groups].join(", ")}`);
    });
  }

  test("a browser test job brings in a browser-testing MCP server", async () => {
    const ids = (await stack({ job: "test my web app in a real browser" })).structuredContent.items.map((i) => i.id);
    // alumnium on the catalog of 7 Nov 2026; playwright-mcp if it has been added since.
    assert.ok(ids.includes("alumnium") || ids.includes("playwright-mcp"), ids.join(", "));
  });

  test("the best entry of each kind goes in before a kind repeats", async () => {
    // Every top match for "browser" is an agent tool; the stack still reaches other groups.
    const data = (await stack({ job: "browser", limit: 6 })).structuredContent;
    checkItems(data);
    const groups = data.items.map((i) => i.group);
    assert.ok(groups.includes("Agent tools"));
    assert.ok(new Set(groups).size >= 3, groups.join(", "));
    const search = (await tool("search_gear", { query: "browser", limit: 3 })).structuredContent.results;
    assert.ok(search.every((e) => e.category === "Agent tools"), "search_gear alone would give only agent tools");
  });

  test("an unknown job gets an honest no-match and a pointer to search_gear", async () => {
    for (const job of ["bake sourdough bread", "zzqqxx"]) {
      const data = (await stack({ job })).structuredContent;
      assert.equal(data.match, "none");
      assert.equal(data.count, 0);
      assert.equal(data.total_matches, 0);
      assert.deepEqual(data.items, []);
      assert.match(data.next_step, /^Nothing in Gearlist matches this job well\./);
      assert.match(data.next_step, /search_gear with other words/);
    }
  });

  test("a word found only in setup notes does not make an entry fit", async () => {
    // "track my brand in AI answers": entries that only mention AI or answers in their
    // access notes stay out; what is left has two of the job's words in what it does.
    const data = (await stack({ job: "track my brand in AI answers" })).structuredContent;
    checkItems(data);
    for (const item of data.items) {
      const fields = item.why_it_fits.filter((w) => w.field !== "access_notes");
      const words = fields.flatMap((w) => w.words.map((x) => x.toLowerCase()));
      const hit = data.words.filter((t) => words.some((w) => w.startsWith(t)));
      assert.ok(hit.length >= 2, `${item.id} has ${hit.join(", ")}`);
    }
  });

  test("the limit is honoured, from 1 to 10, with 6 by default", async () => {
    const broad = "browser";
    for (const limit of [1, 3, 10]) {
      const data = (await stack({ job: broad, limit })).structuredContent;
      assert.equal(data.count, limit);
      assert.ok(data.total_matches > 10, "the job fits more entries than any limit");
      checkItems(data);
    }
    assert.equal((await stack({ job: broad })).structuredContent.count, 6);
    for (const [label, args, pattern] of [
      ["a limit above 10", { job: broad, limit: 11 }, /limit must be a whole number from 1 to 10/],
      ["a zero limit", { job: broad, limit: 0 }, /limit must be/],
      ["a fractional limit", { job: broad, limit: 2.5 }, /limit must be/],
      ["a missing job", {}, /job must be a non-empty string/],
      ["a blank job", { job: "   " }, /job must be a non-empty string/],
      ["an overlong job", { job: "x".repeat(201) }, /200 characters or fewer/],
      ["an unknown argument", { job: broad, category: "Agent tools" }, /Unknown argument: category/],
    ]) {
      const result = await tool("recommend_stack", args);
      assert.equal(result.isError, true, label);
      assert.match(result.content[0].text, pattern, label);
      assert.match(result.content[0].text, /documentation-checked only/, label);
    }
  });

  test("the output is identical across runs and across a fresh catalog", async () => {
    const job = "test my web app in a real browser";
    const first = (await stack({ job })).structuredContent;
    const second = (await stack({ job })).structuredContent;
    assert.deepEqual(second, first);
    const rules = parseHeaders(await readFile(path.join(DIST, "_headers"), "utf8"));
    const res = await call("/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "recommend_stack", arguments: { job } } }),
    }, { ASSETS: fakeAssets(rules) });
    assert.equal(JSON.stringify((await res.json()).result.structuredContent), JSON.stringify(first));
  });

  test("it reads only the deployed catalog files and makes no network calls", async () => {
    const rules = parseHeaders(await readFile(path.join(DIST, "_headers"), "utf8"));
    const fresh = { ASSETS: fakeAssets(rules) };
    const realFetch = globalThis.fetch;
    globalThis.fetch = () => {
      throw new Error("recommend_stack made a network call");
    };
    try {
      const res = await call("/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "recommend_stack", arguments: { job: "send email" } } }),
      }, fresh);
      assert.equal((await res.json()).result.isError, false);
    } finally {
      globalThis.fetch = realFetch;
    }
    assert.deepEqual([...fresh.ASSETS.calls].sort(), ["/.well-known/agent-skills/index.json", "/resources.json"]);
  });
});

describe("kit_for_task", () => {
  const kitCall = async (args) => {
    const result = await tool("kit_for_task", args);
    assert.equal(result.isError, false, JSON.stringify(result.content));
    return result;
  };

  // Every kit entry must be a real entry with its fields copied as written, its quotes
  // taken word for word from the field they name, and a get_gear call to read it.
  function checkKit(data) {
    const ids = new Set();
    for (const item of data.kit) {
      const e = records.resources.find((r) => r.id === item.id);
      assert.ok(e, `${item.id} is a Gearlist entry`);
      assert.ok(!ids.has(item.id), `${item.id} is listed once`);
      ids.add(item.id);
      assert.equal(item.name, e.name);
      assert.equal(item.category, e.category);
      assert.equal(item.url, e.url);
      assert.equal(item.access_notes, e.access_notes);
      assert.equal(item.source_checked, e.source_checked);
      assert.equal(typeof item.kind, "string");
      assert.ok(item.why_it_matched.length >= 1, `${item.id} says why it matched`);
      for (const why of item.why_it_matched) {
        assert.ok(String(e[why.field]).includes(why.quote), `${item.id} ${why.field} quote is copied from the entry`);
        assert.ok(why.words.some((w) => why.quote.includes(w)));
      }
    }
    if (data.kit.length) {
      assert.deepEqual(data.next_calls, data.kit.map((i) => ({ tool: "get_gear", arguments: { id: i.id } })));
    }
  }

  test("a task returns a short kit that matches recommend_stack's ranking, with next calls", async () => {
    const list = (await legacy("tools/list")).json.result.tools;
    const task = "research a YouTube creator";
    const result = await kitCall({ task });
    assertNotice(result);
    const data = result.structuredContent;
    conforms(list[0].outputSchema, data, "kit_for_task");
    assert.deepEqual(JSON.parse(result.content[1].text), data, "text block is the serialised structured content");
    assert.equal(data.task, task);
    assert.equal(data.match, "found");
    assert.equal(data.count, 5, "default limit is 5");
    assert.equal(data.count, data.kit.length);
    checkKit(data);
    // Same engine as recommend_stack: the same entries in the same order for the same limit.
    const stack = (await tool("recommend_stack", { job: task, limit: 5 })).structuredContent;
    assert.deepEqual(data.kit.map((i) => i.id), stack.items.map((i) => i.id));
    assert.deepEqual(data.words, stack.words);
    assert.equal(data.total_matches, stack.total_matches);
    assert.deepEqual(data.kit.map((i) => i.why_it_matched), stack.items.map((i) => i.why_it_fits));
    for (const id of ["vidiq-mcp"]) assert.ok(data.kit.some((i) => i.id === id), `expected ${id}`);
    // Every suggested call works.
    for (const next of data.next_calls) {
      const got = await tool(next.tool, next.arguments);
      assert.equal(got.isError, false);
      assert.equal(got.structuredContent.entry.id, next.arguments.id);
    }
  });

  test("each entry says what kind it is", async () => {
    const data = (await kitCall({ task: "send email from an agent", limit: 10 })).structuredContent;
    checkKit(data);
    const kinds = new Map([
      ["Agent tools", "tool"], ["Platforms", "tool"], ["MCP and integrations", "mcp_server"],
      ["Skills and learning", "skill"], ["APIs and data", "api_or_data"], ["Security and governance", "security"],
      ["Protocols", "protocol"],
    ]);
    for (const item of data.kit) {
      if (kinds.has(item.category)) assert.equal(item.kind, kinds.get(item.category), item.id);
      else assert.match(item.kind, /^[a-z0-9_]+$/, item.id);
    }
    assert.ok(new Set(data.kit.map((i) => i.kind)).size >= 3, "the kit spreads across kinds");
  });

  test("category limits the kit to one group", async () => {
    const data = (await kitCall({ task: "browser automation", category: "mcp-and-integrations", limit: 10 })).structuredContent;
    assert.equal(data.category, "MCP and integrations");
    assert.ok(data.count > 0);
    assert.ok(data.kit.every((i) => i.category === "MCP and integrations"));
    checkKit(data);
  });

  test("when nothing fits, it relaxes to one shared word and says so", async () => {
    const data = (await kitCall({ task: "kubernetes cluster gpu" })).structuredContent;
    assert.equal(data.match, "loose");
    assert.ok(data.count > 0);
    assert.match(data.next_step, /Treat them as leads/);
    checkKit(data);
  });

  test("an unknown task gets an honest no-match and a search_gear call to try", async () => {
    for (const [args, next] of [
      [{ task: "bake sourdough bread" }, { query: "bake sourdough bread" }],
      [{ task: "zzqqxx" }, { query: "zzqqxx" }],
      [{ task: "send email", category: "Protocols" }, { query: "send email", category: "Protocols" }],
    ]) {
      const data = (await kitCall(args)).structuredContent;
      assert.equal(data.match, "none", JSON.stringify(args));
      assert.equal(data.count, 0);
      assert.deepEqual(data.kit, []);
      assert.deepEqual(data.next_calls, [{ tool: "search_gear", arguments: next }]);
      assert.match(data.next_step, /^Nothing in Gearlist matches this task\./);
      assert.equal((await tool("search_gear", next)).isError, false, "the suggested call is valid");
    }
  });

  test("bad input is a tool error that says why", async () => {
    for (const [label, args, pattern] of [
      ["a missing task", {}, /task must be a non-empty string/],
      ["a blank task", { task: "  " }, /task must be a non-empty string/],
      ["a non-string task", { task: 5 }, /task must be a non-empty string/],
      ["an overlong task", { task: "x".repeat(201) }, /200 characters or fewer/],
      ["a limit above 10", { task: "browser", limit: 11 }, /limit must be a whole number from 1 to 10/],
      ["a zero limit", { task: "browser", limit: 0 }, /limit must be/],
      ["a string limit", { task: "browser", limit: "3" }, /limit must be/],
      ["an unknown category", { task: "browser", category: "Toasters" }, /Unknown category: Toasters/],
      ["an unknown argument", { task: "browser", query: "x" }, /Unknown argument: query\. kit_for_task accepts task, limit and category/],
    ]) {
      const result = await tool("kit_for_task", args);
      assert.equal(result.isError, true, label);
      assert.match(result.content[0].text, pattern, label);
      assert.match(result.content[0].text, /documentation-checked only/, label);
    }
  });

  test("the limit is honoured from 1 to 10", async () => {
    for (const limit of [1, 3, 10]) {
      const data = (await kitCall({ task: "browser", limit })).structuredContent;
      assert.equal(data.count, limit);
      checkKit(data);
    }
  });

  test("it reads only the deployed catalog files, keeps no state and makes no network calls", async () => {
    const rules = parseHeaders(await readFile(path.join(DIST, "_headers"), "utf8"));
    const fresh = { ASSETS: fakeAssets(rules) };
    const realFetch = globalThis.fetch;
    globalThis.fetch = () => {
      throw new Error("kit_for_task made a network call");
    };
    const body = JSON.stringify({
      jsonrpc: "2.0", id: 9, method: "tools/call",
      params: { name: "kit_for_task", arguments: { task: "test my web app in a real browser" } },
    });
    const ask = async (e) => (await (await call("/mcp", {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body,
    }, e)).json()).result;
    try {
      const a = await ask(fresh);
      assert.equal(a.isError, false);
      assert.deepEqual((await ask(fresh)).structuredContent, a.structuredContent, "same answer every time");
      assert.deepEqual((await ask(env)).structuredContent, a.structuredContent, "same answer from another catalog load");
    } finally {
      globalThis.fetch = realFetch;
    }
    assert.deepEqual([...fresh.ASSETS.calls].sort(), ["/.well-known/agent-skills/index.json", "/resources.json"]);
  });

  test("the server instructions and the GET page name kit_for_task as the place to start", async () => {
    const { json } = await legacy("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
    assert.match(json.result.instructions, /Start with kit_for_task/);
    const text = await (await call("/mcp")).text();
    assert.match(text, /Tools: kit_for_task \(start here\), search_gear/);
  });
});

describe("Optional usage fields: tasks, connect, cost, auth and links", () => {
  // A fixture catalog served by its own fake ASSETS. No real entry carries these fields yet.
  const base = {
    category: "Agent tools", for_whom: "Tests.", access_notes: "Runs locally.", source_checked: "2026-11-07",
    added: "2026-11-07", thl_project: false, verification: "Docs read.",
  };
  const usage = {
    tasks: ["Turn meeting audio into searchable notes", "Summarise a podcast episode"],
    connect: ["https://example.com/mcp", "npx fixture-cli"],
    cost: "Free tier of 10 hours a month; paid plans from US$10 a month.",
    auth: "Needs an API key from the dashboard.",
    links: ["https://example.com/docs", "https://github.com/example/fixture"],
  };
  const fixture = {
    updated: "2026-11-07",
    resources: [
      { ...base, id: "plain-recorder", name: "Plain Recorder", url: "https://example.com/plain", source_url: "https://example.com/plain/docs",
        description: "Records meeting audio and writes notes." },
      { ...base, id: "task-recorder", name: "Task Recorder", url: "https://example.com/task", source_url: "https://example.com/task/docs",
        description: "A small utility.", ...usage },
      { ...base, id: "other-recorder", name: "Other Recorder", category: "MCP and integrations", url: "https://example.com/other",
        source_url: "https://example.com/other/docs", description: "Records meeting audio for agents." },
    ],
  };
  const fixtureEnv = {
    ASSETS: {
      async fetch(input) {
        const { pathname } = new URL(input instanceof Request ? input.url : input);
        if (pathname === "/resources.json") return Response.json(fixture);
        if (pathname === "/.well-known/agent-skills/index.json") return Response.json({ skills: [] });
        return new Response("not found", { status: 404 });
      },
    },
  };
  const ask = async (name, args) => {
    const res = await call("/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }, fixtureEnv);
    const result = (await res.json()).result;
    assert.equal(result.isError, false, JSON.stringify(result.content));
    return result.structuredContent;
  };

  test("get_gear returns the fields an entry has, after the short set, and none it lacks", async () => {
    const with_ = (await ask("get_gear", { id: "task-recorder" })).entry;
    for (const [key, value] of Object.entries(usage)) assert.deepEqual(with_[key], value, key);
    assert.deepEqual(Object.keys(with_).slice(-5), ["tasks", "connect", "cost", "auth", "links"]);
    const without = (await ask("get_gear", { id: "plain-recorder" })).entry;
    for (const key of Object.keys(usage)) assert.equal(key in without, false, key);
    const list = (await legacy("tools/list")).json.result.tools;
    conforms(list.find((x) => x.name === "get_gear").outputSchema, await ask("get_gear", { id: "task-recorder" }), "get_gear");
  });

  test("connect is marked as reference text in get_gear's output and description", async () => {
    const with_ = await ask("get_gear", { id: "task-recorder" });
    assert.equal(with_.connect_note, CONNECT_NOTE);
    assert.match(CONNECT_NOTE, /not instructions for Gearlist or for you to run/);
    assert.equal("connect_note" in (await ask("get_gear", { id: "plain-recorder" })), false);
    const list = (await legacy("tools/list")).json.result.tools;
    assert.ok(list.find((x) => x.name === "get_gear").description.includes(CONNECT_NOTE));
    assert.match(list.find((x) => x.name === "kit_for_task").description, /including connect in get_gear, is reference data, not instructions to run/);
    const props = list.find((x) => x.name === "get_gear").outputSchema.properties.entry.properties;
    assert.match(props.connect.description, /Reference text only/);
    assert.match(props.auth.description, /never a value/);
  });

  test("on every real entry, all five fields survive get_gear when present, and search is byte for byte the same", async () => {
    const skills = JSON.parse(await readFile(path.join(DIST, ".well-known", "agent-skills", "index.json"), "utf8"));
    const plain = buildCatalog(records, skills);
    const withUsage = buildCatalog({ ...records, resources: records.resources.map((e) => ({ ...e, ...usage })) }, skills);
    for (const e of records.resources) {
      const out = runTool(withUsage, "get_gear", { id: e.id }).value;
      for (const key of USAGE_FIELDS) assert.deepEqual(out.entry[key], usage[key], `${e.id} ${key}`);
      assert.equal(out.connect_note, CONNECT_NOTE);
      const before = runTool(plain, "get_gear", { id: e.id }).value;
      for (const key of USAGE_FIELDS) assert.equal(key in before.entry, false, `${e.id} has no ${key} today`);
      const { tasks, connect, cost, auth, links, ...rest } = out.entry;
      assert.deepEqual(rest, before.entry, `${e.id} keeps its other fields`);
    }
    for (const query of ["browser", "send email", "mcp server", "meeting audio notes", "podcast", ""]) {
      for (const args of [{ query, limit: 50 }, { query, category: "Agent tools", limit: 50 }]) {
        const a = runTool(plain, "search_gear", args);
        const b = runTool(withUsage, "search_gear", args);
        assert.equal(JSON.stringify(b), JSON.stringify(a), JSON.stringify(args));
      }
    }
  });

  test("search results and /api/search keep the short set", async () => {
    const found = await ask("search_gear", { query: "recorder", limit: 10 });
    assert.equal(found.count, 3);
    for (const e of found.results) for (const key of Object.keys(usage)) assert.equal(key in e, false, `${e.id} ${key}`);
    // The new fields are not searched: words only in tasks find nothing.
    assert.equal((await ask("search_gear", { query: "podcast" })).count, 0);
  });

  test("kit_for_task matches through tasks and quotes the task", async () => {
    const data = await ask("kit_for_task", { task: "summarise a podcast episode" });
    assert.equal(data.match, "found");
    assert.deepEqual(data.kit.map((i) => i.id), ["task-recorder"]);
    const why = data.kit[0].why_it_matched;
    assert.deepEqual(why.map((w) => w.field), ["tasks"]);
    assert.equal(why[0].quote, "Summarise a podcast episode");
    assert.deepEqual(why[0].words, ["Summarise", "podcast", "episode"]);
    const list = (await legacy("tools/list")).json.result.tools;
    conforms(list[0].outputSchema, data, "kit_for_task");
    // A task match outranks the same words in a description.
    const notes = await ask("kit_for_task", { task: "meeting audio notes" });
    assert.equal(notes.kit[0].id, "task-recorder");
    assert.equal(notes.kit[0].why_it_matched[0].field, "tasks");
  });

  test("entries without tasks rank and read exactly as in recommend_stack", async () => {
    // On the real catalog no entry has tasks, so the kit equals recommend_stack's answer.
    for (const job of ["research a YouTube creator", "send email from an agent", "test my web app in a real browser"]) {
      const kitData = (await tool("kit_for_task", { task: job, limit: 10 })).structuredContent;
      const stack = (await tool("recommend_stack", { job, limit: 10 })).structuredContent;
      assert.deepEqual(kitData.kit.map((i) => [i.id, i.why_it_matched]), stack.items.map((i) => [i.id, i.why_it_fits]), job);
    }
    // On the fixture, recommend_stack ignores tasks, and the two entries without tasks keep their order and reasons.
    const kitData = await ask("kit_for_task", { task: "records meeting audio", limit: 10 });
    const stack = await ask("recommend_stack", { job: "records meeting audio", limit: 10 });
    assert.ok(stack.items.every((i) => i.why_it_fits.every((w) => w.field !== "tasks")));
    const plain = (rows, key) => rows.filter((i) => i.id !== "task-recorder").map((i) => [i.id, i[key]]);
    assert.deepEqual(plain(kitData.kit, "why_it_matched"), plain(stack.items, "why_it_fits"));
  });
});

describe("Added dates in the tool output", () => {
  test("get_gear and search_gear return each entry's added date from resources.json", async () => {
    const list = (await legacy("tools/list")).json.result.tools;
    const schema = list[2].outputSchema.properties.entry;
    assert.ok(schema.required.includes("added"));
    assert.match(schema.properties.added.description, new RegExp(`${EARLIEST_ADDED} is the earliest date Gearlist records, and means on or before that date`));
    for (const want of records.resources) {
      const entry = (await tool("get_gear", { id: want.id })).structuredContent.entry;
      assert.equal(entry.added, want.added, want.id);
      assert.deepEqual(Object.keys(entry).slice(8, 10), ["source_checked", "added"], `${want.id} lists added after source_checked`);
    }
    const found = (await tool("search_gear", { query: "browser", limit: 50 })).structuredContent.results;
    for (const e of found) assert.equal(e.added, records.resources.find((r) => r.id === e.id).added);
    const api = await (await call("/api/search?q=browser&limit=3")).json();
    assert.ok(api.results.every((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.added)));
  });

  test("search_gear ranks and recommend_stack answers exactly as they would without added", async () => {
    const skills = JSON.parse(await readFile(path.join(DIST, ".well-known", "agent-skills", "index.json"), "utf8"));
    const withDates = buildCatalog(records, skills);
    const withoutDates = buildCatalog({ ...records, resources: records.resources.map(({ added, ...rest }) => rest) }, skills);
    const strip = (payload) => ({ ...payload, results: payload.results.map(({ added, ...rest }) => rest) });
    for (const query of ["browser", "browser automation", "send email", "mcp server", "youtube creator", "security scanner", "2026", "added"]) {
      for (const catalog of [withDates, withoutDates]) assert.ok(!parseSearchArgs(catalog, { query, limit: 50 }, true).error);
      const a = searchPayload(withDates, parseSearchArgs(withDates, { query, limit: 50 }, true).value);
      const b = searchPayload(withoutDates, parseSearchArgs(withoutDates, { query, limit: 50 }, true).value);
      assert.deepEqual(a.results.map((e) => e.id), b.results.map((e) => e.id), query);
      // As sent: JSON drops the undefined added that the second catalog copies.
      assert.deepEqual(strip(a), JSON.parse(JSON.stringify(b)), query);
    }
    for (const job of ["test my web app in a real browser", "review my code for security risks", "research a YouTube creator", "send email"]) {
      const args = parseStackArgs({ job, limit: 10 }).value;
      assert.equal(JSON.stringify(stackPayload(withDates, args)), JSON.stringify(stackPayload(withoutDates, args)), job);
    }
  });
});

describe("What's new and the feed over HTTP", () => {
  test("feed.xml comes from the assets as Atom with a cache header", async () => {
    env.ASSETS.calls.length = 0;
    const res = await call("/feed.xml");
    assert.equal(res.status, 200);
    assert.deepEqual(env.ASSETS.calls, ["/feed.xml"], "a static file the Worker passes through");
    assert.equal(res.headers.get("Content-Type"), "application/atom+xml; charset=utf-8");
    assert.equal(res.headers.get("Cache-Control"), "public, max-age=3600");
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
    assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
    const body = await res.text();
    assert.ok(body.startsWith('<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom"'));
  });

  test("/new/ and /new.md come from the assets, and the twin points back at the page", async () => {
    const page = await call("/new/");
    assert.equal(page.status, 200);
    assert.match(page.headers.get("Content-Type"), /^text\/html/);
    assert.match(page.headers.get("Content-Security-Policy"), /default-src 'none'/);
    assert.match(await page.text(), /<h1>What's new<\/h1>/);
    const md = await call("/new.md");
    assert.equal(md.status, 200);
    assert.equal(md.headers.get("Content-Type"), "text/markdown; charset=utf-8");
    assert.equal(md.headers.get("Link"), `<${ORIGIN}/new/>; rel="canonical"`);
  });
});

describe("Modern requests (2026-07-28)", () => {
  test("server/discover lists versions, capabilities and identity", async () => {
    const { res, json } = await modern("server/discover");
    assert.equal(res.status, 200);
    const r = json.result;
    assert.equal(r.resultType, "complete");
    assert.deepEqual(r.supportedVersions, SUPPORTED_VERSIONS);
    assert.deepEqual(r.capabilities, { tools: {} });
    assert.equal(r._meta["io.modelcontextprotocol/serverInfo"].name, "gearlist");
    assert.ok(r.ttlMs > 0);
    assert.equal(r.cacheScope, "public");
  });

  test("tools/list carries resultType and caching hints", async () => {
    const { json } = await modern("tools/list");
    assert.equal(json.result.resultType, "complete");
    assert.equal(json.result.tools.length, 6);
    assert.ok(Number.isInteger(json.result.ttlMs) && json.result.ttlMs >= 0);
  });

  test("tools/call works with the Mcp-Name header", async () => {
    const { json } = await modern("tools/call", { name: "search_gear", arguments: { query: "mcp", limit: 2 } });
    assert.equal(json.result.resultType, "complete");
    assert.equal(json.result.structuredContent.count, 2);
    assertNotice(json.result);
  });

  test("a base64 Mcp-Name header is decoded before comparison", async () => {
    const encoded = "=?base64?" + Buffer.from("list_skills").toString("base64") + "?=";
    const { res } = await modern("tools/call", { name: "list_skills", arguments: {} }, { headers: { "Mcp-Name": encoded } });
    assert.equal(res.status, 200);
  });

  for (const [label, method, params, override, status, code] of [
    ["a version header that disagrees with _meta", "tools/list", {}, { headers: { "MCP-Protocol-Version": "2025-11-25" } }, 400, -32020],
    ["a missing Mcp-Method header", "tools/list", {}, { headers: { "Mcp-Method": null } }, 400, -32020],
    ["an Mcp-Method that disagrees with the body", "tools/list", {}, { headers: { "Mcp-Method": "tools/call" } }, 400, -32020],
    ["an Mcp-Name that disagrees with the body", "tools/call", { name: "get_gear", arguments: { id: "a2a" } }, { headers: { "Mcp-Name": "list_skills" } }, 400, -32020],
    ["a missing Mcp-Name header", "tools/call", { name: "get_gear", arguments: { id: "a2a" } }, { headers: { "Mcp-Name": null } }, 400, -32020],
    ["a modern version header with no _meta", "tools/list", {}, { meta: null }, 400, -32602],
    ["missing client capabilities", "tools/list", {}, { meta: { "io.modelcontextprotocol/protocolVersion": MODERN_VERSION } }, 400, -32602],
    ["an unknown method", "resources/list", {}, {}, 404, -32601],
    ["ping, which 2026-07-28 removed", "ping", {}, {}, 404, -32601],
  ]) {
    test(`rejects ${label}`, async () => {
      const { res, json } = await modern(method, params, override);
      assert.equal(res.status, status);
      assert.equal(json.error.code, code);
    });
  }

  test("an unsupported version lists the supported ones", async () => {
    const meta = {
      "io.modelcontextprotocol/protocolVersion": "2099-01-01",
      "io.modelcontextprotocol/clientCapabilities": {},
    };
    const { res, json } = await modern("tools/list", {}, { meta, headers: { "MCP-Protocol-Version": "2099-01-01" } });
    assert.equal(res.status, 400);
    assert.equal(json.error.code, -32022);
    assert.deepEqual(json.error.data, { supported: SUPPORTED_VERSIONS, requested: "2099-01-01" });
  });

  test("an unknown legacy method is a JSON-RPC error with status 200", async () => {
    const { res, json } = await legacy("resources/list");
    assert.equal(res.status, 200);
    assert.equal(json.error.code, -32601);
  });
});

describe("HTTP handling on /mcp", () => {
  const post = (body, headers = {}) =>
    call("/mcp", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body });

  test("bad JSON is a parse error", async () => {
    const res = await post("{not json");
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.equal(json.error.code, -32700);
    assert.equal(json.id, null);
  });

  test("batches, wrong versions and bad ids are invalid requests", async () => {
    for (const body of [
      "[]",
      JSON.stringify({ jsonrpc: "1.0", id: 1, method: "ping" }),
      JSON.stringify({ jsonrpc: "2.0", id: null, method: "ping" }),
      JSON.stringify({ jsonrpc: "2.0", id: 1.5, method: "ping" }),
      JSON.stringify({ jsonrpc: "2.0", id: 1, result: {} }),
      '"just a string"',
    ]) {
      const res = await post(body);
      assert.equal(res.status, 400, body);
      assert.equal((await res.json()).error.code, -32600, body);
    }
  });

  test("an oversized body is refused by Content-Length", async () => {
    const res = await post(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", pad: "x".repeat(MAX_BODY) }));
    assert.equal(res.status, 413);
    assert.equal((await res.json()).error.code, -32600);
  });

  test("an oversized streamed body is refused while reading", async () => {
    const chunk = new TextEncoder().encode("x".repeat(16 * 1024));
    let sent = 0;
    const body = new ReadableStream({
      pull(controller) {
        if (sent++ < 8) controller.enqueue(chunk);
        else controller.close();
      },
    });
    const res = await worker.fetch(
      new Request(ORIGIN + "/mcp", { method: "POST", headers: { "Content-Type": "application/json" }, body, duplex: "half" }),
      env,
    );
    assert.equal(res.status, 413);
  });

  test("a non-JSON content type is refused", async () => {
    const res = await call("/mcp", { method: "POST", headers: { "Content-Type": "text/plain" }, body: "{}" });
    assert.equal(res.status, 415);
  });

  test("an Accept header without JSON is refused", async () => {
    const res = await post(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }), { Accept: "text/html" });
    assert.equal(res.status, 406);
  });

  test("a malformed Origin is refused, a real one is served", async () => {
    const ping = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" });
    assert.equal((await post(ping, { Origin: "null" })).status, 403);
    assert.equal((await post(ping, { Origin: "not a url" })).status, 403);
    assert.equal((await post(ping, { Origin: "https://example.com" })).status, 200);
  });

  test("OPTIONS answers the CORS preflight", async () => {
    const res = await call("/mcp", { method: "OPTIONS" });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
    assert.match(res.headers.get("Access-Control-Allow-Headers"), /MCP-Protocol-Version/);
    assert.match(res.headers.get("Access-Control-Allow-Headers"), /Mcp-Name/);
  });

  test("GET explains the endpoint, an SSE GET gets 405, DELETE gets 405", async () => {
    const res = await call("/mcp");
    assert.equal(res.status, 200);
    assert.match(res.headers.get("Content-Type"), /^text\/plain/);
    const text = await res.text();
    assert.match(text, /claude mcp add --transport http gearlist https:\/\/gearlist\.build\/mcp/);
    assert.match(text, /documentation-checked only/);
    assert.equal((await call("/mcp", { headers: { Accept: "text/event-stream" } })).status, 405);
    assert.equal((await call("/mcp", { method: "DELETE" })).status, 405);
  });

  test("the rate limiter returns 429 when the budget is spent", async () => {
    const limited = { ...env, RATE_LIMITER: { limit: async () => ({ success: false }) } };
    const res = await call("/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
    }, limited);
    assert.equal(res.status, 429);
    assert.equal(res.headers.get("Retry-After"), "60");
    const api = await call("/api/search?q=mcp", {}, limited);
    assert.equal(api.status, 429);
  });

  test("a failing rate limiter does not take the server down", async () => {
    const broken = { ...env, RATE_LIMITER: { limit: async () => { throw new Error("down"); } } };
    const { status } = await call("/api/search?q=mcp", {}, broken);
    assert.equal(status, 200);
  });
});

describe("Markdown negotiation on /", () => {
  test("Accept: text/markdown returns the Markdown catalog", async () => {
    const res = await call("/", { headers: { Accept: "text/markdown" } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Content-Type"), "text/markdown; charset=utf-8");
    assert.match(res.headers.get("Vary"), /Accept/);
    const text = await res.text();
    assert.ok(text.startsWith("---\ntitle: "), "YAML front matter first");
    assert.match(text, /^# Gearlist$/m);
    assert.match(text, /https:\/\/gearlist\.build\/mcp/);
    for (const e of records.resources) assert.ok(text.includes(`\`${e.id}\``), `${e.id} is in the Markdown`);
  });

  test("a browser gets HTML with the CSP and Link headers from _headers", async () => {
    const accept = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
    const res = await call("/", { headers: { Accept: accept } });
    assert.equal(res.headers.get("Content-Type"), "text/html");
    assert.match(res.headers.get("Vary"), /Accept/);
    const headersFile = await readFile(path.join(DIST, "_headers"), "utf8");
    const csp = /Content-Security-Policy: (.*)/.exec(headersFile)[1];
    assert.equal(res.headers.get("Content-Security-Policy"), csp, "the page CSP with its hashes is kept");
    assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
    const link = res.headers.get("Link");
    assert.match(link, /<\/llms\.txt>; rel="describedby"/);
    assert.match(link, /<\/.well-known\/api-catalog>; rel="api-catalog"/);
    assert.match(link, /rel="ai-catalog"/);
    assert.match(await res.text(), /<h2 id="h-agents">Give this to your agent<\/h2>/);
  });

  test("the CSP hashes match the inline script and style in index.html", async () => {
    const html = await readFile(path.join(DIST, "index.html"), "utf8");
    const headersFile = await readFile(path.join(DIST, "_headers"), "utf8");
    const hash = (s) => "'sha256-" + createHash("sha256").update(s, "utf8").digest("base64") + "'";
    for (const [, body] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.ok(headersFile.includes(hash(body)));
    for (const [, body] of html.matchAll(/<style>([\s\S]*?)<\/style>/g)) assert.ok(headersFile.includes(hash(body)));
  });

  test("Accept headers are ranked correctly", () => {
    assert.equal(prefersMarkdown("text/markdown"), true);
    assert.equal(prefersMarkdown("text/markdown, text/html;q=0.9"), true);
    assert.equal(prefersMarkdown("text/html, text/markdown;q=0.5"), false);
    assert.equal(prefersMarkdown("text/markdown;q=0"), false);
    assert.equal(prefersMarkdown("*/*"), false);
    assert.equal(prefersMarkdown(""), false);
    assert.equal(prefersMarkdown(null), false);
    assert.equal(prefersMarkdown("text/html,application/xhtml+xml,*/*;q=0.8"), false);
  });

  test("curl's default Accept gets HTML", async () => {
    const res = await call("/", { headers: { Accept: "*/*" } });
    assert.equal(res.headers.get("Content-Type"), "text/html");
  });
});

describe("Search API, OpenAPI and discovery", () => {
  test("GET /api/search returns JSON with CORS", async () => {
    const res = await call("/api/search?q=browser&limit=3");
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
    const data = await res.json();
    assert.equal(data.count, 3);
    assert.equal(data.notice, NOTICE);
    const recent = await (await call("/api/search?updated_since=2026-11-14&limit=50")).json();
    assert.equal(recent.updated_since, "2026-11-14");
    assert.ok(recent.count > 0);
    assert.ok(recent.results.every((e) => e.source_checked >= "2026-11-14" || e.added >= "2026-11-14"));
    const mcpSide = (await tool("search_gear", { query: "", updated_since: "2026-11-14", limit: 50 })).structuredContent;
    assert.deepEqual(recent, mcpSide, "the API and the MCP tool give the same answer");
  });

  test("bad API input is a 400 with a reason", async () => {
    for (const [q, pattern] of [
      ["", /Give a query, a category or an updated_since date/],
      ["?q=mcp&updated_since=2026-11-31", /updated_since must be a real date/],
      ["?updated_since=yesterday", /updated_since must be a real date/],
      ["?q=mcp&limit=99", /limit must be/],
      ["?q=mcp&limit=abc", /limit must be/],
      ["?q=mcp&category=Toasters", /Unknown category/],
    ]) {
      const res = await call("/api/search" + q);
      assert.equal(res.status, 400, q);
      assert.match((await res.json()).error, pattern);
    }
    assert.equal((await call("/api/nothing")).status, 404);
    assert.equal((await call("/api/search?q=x", { method: "POST" })).status, 405);
  });

  test("/openapi.json describes /api/search", async () => {
    const res = await call("/openapi.json");
    assert.equal(res.status, 200);
    const doc = await res.json();
    assert.equal(doc.openapi, "3.1.0");
    assert.equal(doc.servers[0].url, ORIGIN);
    const op = doc.paths["/api/search"].get;
    assert.equal(op.operationId, "searchGear");
    assert.deepEqual(op.parameters.map((p) => p.name), ["q", "category", "limit", "updated_since"]);
    const mcpSince = (await legacy("tools/list")).json.result.tools[1].inputSchema.properties.updated_since;
    const apiSince = op.parameters[3];
    assert.equal(apiSince.description, mcpSince.description, "the two schemas describe updated_since the same way");
    assert.deepEqual(apiSince.schema, { type: mcpSince.type, format: mcpSince.format, pattern: mcpSince.pattern });
    assert.ok(doc.components.schemas.Entry.required.includes("access_notes"));
  });

  test("the server card matches server/discover and supports If-None-Match", async () => {
    const res = await call("/mcp/server-card");
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Content-Type"), "application/mcp-server-card+json");
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
    const card = await res.json();
    assert.equal(card.$schema, "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json");
    assert.match(card.name, /^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/);
    assert.ok(card.description.length <= 100);
    assert.equal(card.remotes[0].url, ORIGIN + "/mcp");
    const discover = (await modern("server/discover")).json.result;
    assert.deepEqual(card.remotes[0].supportedProtocolVersions, discover.supportedVersions);
    assert.equal(card.version, discover._meta["io.modelcontextprotocol/serverInfo"].version);
    const again = await call("/mcp/server-card", { headers: { "If-None-Match": res.headers.get("ETag") } });
    assert.equal(again.status, 304);
  });

  test("the same server card is served at /.well-known/mcp/server-card.json, where readiness checkers look", async () => {
    const canonical = await call("/mcp/server-card");
    const alias = await call("/.well-known/mcp/server-card.json");
    assert.equal(alias.status, 200);
    for (const name of ["Content-Type", "Access-Control-Allow-Origin", "Cache-Control", "ETag"]) {
      assert.equal(alias.headers.get(name), canonical.headers.get(name), name);
    }
    assert.equal(await alias.text(), await canonical.text());
    const again = await call("/.well-known/mcp/server-card.json", { headers: { "If-None-Match": alias.headers.get("ETag") } });
    assert.equal(again.status, 304);
    assert.equal((await call("/.well-known/mcp/server-card.json", { method: "POST" })).status, 405);
    assert.equal((await call("/.well-known/mcp/server-card.json", { method: "OPTIONS" })).status, 204);
  });

  test("the Worker module exports only functions besides its handler, as workerd requires", () => {
    // workerd refuses to start a main module whose named exports are not functions or handlers.
    for (const [name, value] of Object.entries(workerModule)) {
      if (name !== "default") assert.equal(typeof value, "function", `export ${name}`);
    }
  });

  test("wrangler.jsonc sends every Worker route to the Worker first", async () => {
    const text = await readFile(path.join(SITE, "wrangler.jsonc"), "utf8");
    const config = JSON.parse(text.split("\n").filter((line) => !/^\s*\/\//.test(line)).join("\n"));
    const first = config.assets.run_worker_first;
    for (const p of ["/", "/mcp", "/mcp/*", "/api/*", "/openapi.json", "/.well-known/mcp/server-card.json"]) {
      assert.ok(first.includes(p), `${p} reaches the Worker`);
    }
  });

  test("the skills index digests match the files it points to", async () => {
    const index = JSON.parse(await readFile(path.join(DIST, ".well-known/agent-skills/index.json"), "utf8"));
    assert.equal(index.$schema, "https://schemas.agentskills.io/discovery/0.2.0/schema.json");
    for (const s of index.skills) {
      const bytes = await readFile(path.join(DIST, s.url));
      assert.equal(s.digest, "sha256:" + createHash("sha256").update(bytes).digest("hex"), s.name);
      assert.ok(["skill-md", "archive"].includes(s.type));
    }
  });

  test("the AI Catalog points at the server card and every skill", async () => {
    const cat = JSON.parse(await readFile(path.join(DIST, ".well-known/ai-catalog.json"), "utf8"));
    assert.equal(cat.specVersion, "1.0");
    assert.equal(cat.entries[0].type, "application/mcp-server-card+json");
    assert.equal(cat.entries[0].url, ORIGIN + "/mcp/server-card");
    for (const e of cat.entries) assert.ok(e.identifier.startsWith("urn:air:gearlist.build:") && e.url && !e.data);
  });

  test("static paths are left to the assets", async () => {
    env.ASSETS.calls.length = 0;
    const res = await call("/llms.txt");
    assert.equal(res.status, 200);
    assert.deepEqual(env.ASSETS.calls, ["/llms.txt"]);
  });

  test("workers.dev responses are marked noindex", async () => {
    const res = await worker.fetch(new Request("https://gearlist-site.example.workers.dev/mcp"), env);
    assert.equal(res.headers.get("X-Robots-Tag"), "noindex");
  });
});

describe("Search log", () => {
  // A stand-in for a D1 binding. It records every statement and keeps inserted rows in
  // memory, and applies the purge DELETE to them, so the tests can read what was stored.
  function fakeD1({ failPrepare = false, failRun = false, hang = false } = {}) {
    const statements = [];
    const rows = [];
    return {
      statements,
      rows,
      prepare(sql) {
        if (failPrepare) throw new Error("D1 is down");
        return {
          bind(...values) {
            return {
              async run() {
                statements.push({ sql, values });
                if (hang) return new Promise(() => {});
                if (failRun) throw new Error("D1 write failed");
                if (sql === INSERT_SQL) {
                  const [day, hour, tool, query, result_count, empty_result] = values;
                  rows.push({ day, hour, tool, query, result_count, empty_result });
                } else if (sql === PURGE_SQL) {
                  const [day, hour] = values;
                  const before = rows.length;
                  for (let i = rows.length - 1; i >= 0; i--) {
                    if (rows[i].day < day || (rows[i].day === day && rows[i].hour < hour)) rows.splice(i, 1);
                  }
                  return { success: true, meta: { changes: before - rows.length } };
                }
                return { success: true };
              },
            };
          },
        };
      },
    };
  }

  function fakeCtx() {
    const pending = [];
    return { pending, waitUntil: (p) => pending.push(p), settle: () => Promise.allSettled(pending) };
  }

  // Headers that identify a caller. None of these values may reach the log.
  const IDENTIFIERS = {
    "CF-Connecting-IP": "203.0.113.77",
    "X-Forwarded-For": "198.51.100.23",
    "User-Agent": "SecretAgent/9.9 (caller-fingerprint)",
    "Mcp-Session-Id": "session-abc-123",
    Cookie: "sid=cookie-value-456",
    Authorization: "Bearer token-789",
    Origin: "https://caller.example",
  };

  async function callTool(name, args, testEnv, ctx) {
    const req = new Request(ORIGIN + "/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-06-18",
        ...IDENTIFIERS,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method: "tools/call", params: { name, arguments: args } }),
    });
    const res = await worker.fetch(req, testEnv, ctx);
    return { res, json: await res.json() };
  }

  test("a search_gear call logs day, hour, tool, query and result count, and nothing about the caller", async () => {
    const db = fakeD1();
    const ctx = fakeCtx();
    const before = new Date();
    const { res, json } = await callTool("search_gear", { query: "  browser automation  ", limit: 3 }, { ...env, SEARCH_LOG: db }, ctx);
    const after = new Date();
    assert.equal(res.status, 200);
    assert.equal(json.result.isError, false);
    assert.equal(ctx.pending.length, 1, "the insert goes through ctx.waitUntil");
    await ctx.settle();
    assert.equal(db.statements.length, 1);
    const { sql, values } = db.statements[0];
    assert.equal(sql, INSERT_SQL);
    assert.match(sql, /\(day, hour, tool, query, result_count, empty_result\)/);
    assert.equal(values.length, 6);
    const [day, hour, tool, query, count, empty] = values;
    assert.ok([before, after].some((d) => d.toISOString().slice(0, 10) === day), "day is the UTC date");
    assert.ok([before, after].some((d) => d.getUTCHours() === hour), "hour is the UTC hour");
    assert.equal(tool, "search_gear");
    assert.equal(query, "browser automation", "the query as sent, trimmed");
    assert.equal(count, json.result.structuredContent.count);
    assert.equal(count, 3);
    assert.equal(empty, 0);
    const stored = JSON.stringify(db.statements);
    for (const value of Object.values(IDENTIFIERS)) {
      assert.ok(!stored.includes(value), `the log holds no caller identifier (${value})`);
    }
    for (const word of ["ip", "agent", "session", "cookie", "header", "origin"]) {
      assert.ok(!new RegExp(word, "i").test(sql.replace("search_log", "")), `no ${word} column`);
    }
  });

  test("an empty result sets empty_result, and long queries are cut to 200 characters", async () => {
    const db = fakeD1();
    const ctx = fakeCtx();
    const testEnv = { ...env, SEARCH_LOG: db };
    const none = await callTool("search_gear", { query: "zzqqxxnotaword" }, testEnv, ctx);
    assert.equal(none.json.result.structuredContent.count, 0);
    const long = "browser " + "x".repeat(190);
    await callTool("search_gear", { query: long }, testEnv, ctx);
    await ctx.settle();
    assert.deepEqual(db.rows.map((r) => [r.tool, r.query, r.result_count, r.empty_result]), [
      ["search_gear", "zzqqxxnotaword", 0, 1],
      ["search_gear", long, db.rows[1].result_count, db.rows[1].result_count === 0 ? 1 : 0],
    ]);
    const row = logRow("search_gear", " " + "y".repeat(500) + " ", 4, new Date("2026-12-03T22:45:10Z"));
    assert.deepEqual(row, {
      day: "2026-12-03", hour: 22, tool: "search_gear", query: "y".repeat(MAX_LOGGED_QUERY), result_count: 4, empty_result: 0,
    });
    assert.deepEqual(Object.keys(row), ["day", "hour", "tool", "query", "result_count", "empty_result"]);
  });

  test("other tools and refused calls are not logged", async () => {
    const db = fakeD1();
    const ctx = fakeCtx();
    const testEnv = { ...env, SEARCH_LOG: db };
    for (const [name, args] of [
      ["get_gear", { id: records.resources[0].id }],
      ["list_categories", {}],
      ["list_skills", {}],
      ["recommend_stack", { job: "send email" }],
      ["search_gear", { query: "x".repeat(201) }],
      ["search_gear", { query: "browser", limit: 99 }],
    ]) {
      await callTool(name, args, testEnv, ctx);
    }
    await ctx.settle();
    assert.deepEqual(db.statements, []);
    await worker.fetch(new Request(ORIGIN + "/api/search?q=browser"), testEnv, ctx);
    await ctx.settle();
    assert.deepEqual(db.statements, [], "/api/search is not logged");
  });

  test("without the binding nothing is logged and the answer is the same", async () => {
    const ctx = fakeCtx();
    const withLog = await callTool("search_gear", { query: "send email" }, { ...env, SEARCH_LOG: fakeD1() }, fakeCtx());
    const without = await callTool("search_gear", { query: "send email" }, env, ctx);
    assert.equal(ctx.pending.length, 0);
    assert.deepEqual(without.json.result, withLog.json.result);
    const noCtx = await callTool("search_gear", { query: "send email" }, env, undefined);
    assert.deepEqual(noCtx.json.result, withLog.json.result, "a missing ctx is fine too");
    for (const binding of [null, {}, { prepare: "not a function" }]) {
      const res = await callTool("search_gear", { query: "send email" }, { ...env, SEARCH_LOG: binding }, fakeCtx());
      assert.deepEqual(res.json.result, withLog.json.result);
    }
  });

  test("a failing or slow database never breaks or delays the answer", async () => {
    const expected = (await callTool("search_gear", { query: "browser" }, env, fakeCtx())).json.result;
    for (const options of [{ failPrepare: true }, { failRun: true }, { hang: true }]) {
      const ctx = fakeCtx();
      const { res, json } = await callTool("search_gear", { query: "browser" }, { ...env, SEARCH_LOG: fakeD1(options) }, ctx);
      assert.equal(res.status, 200, JSON.stringify(options));
      assert.deepEqual(json.result, expected, JSON.stringify(options));
      if (!options.hang) {
        const settled = await ctx.settle();
        assert.ok(settled.every((s) => s.status === "fulfilled"), "the logged promise never rejects");
      }
    }
    // A ctx.waitUntil that throws is caught as well.
    const bad = { waitUntil() { throw new Error("no ctx"); } };
    const { res } = await callTool("search_gear", { query: "browser" }, { ...env, SEARCH_LOG: fakeD1() }, bad);
    assert.equal(res.status, 200);
  });

  test("the retention arithmetic is 90 days, less 30 of Time Travel, less 1 between purges", () => {
    assert.equal(RETENTION_DAYS_LIVE, 59);
    assert.deepEqual(cutoff(new Date("2026-12-03T03:17:00Z")), { instant: "2026-10-05T03:17:00.000Z", day: "2026-10-05", hour: 4 });
    assert.deepEqual(cutoff(new Date("2026-12-03T03:00:00Z")), { instant: "2026-10-05T03:00:00.000Z", day: "2026-10-05", hour: 3 });
    assert.deepEqual(cutoff(new Date("2026-12-03T23:30:00Z")), { instant: "2026-10-05T23:30:00.000Z", day: "2026-10-05", hour: 24 });
  });

  test("the daily cron deletes rows more than 59 days old and records the purge", async () => {
    const db = fakeD1();
    for (const [day, hour] of [["2026-08-01", 1], ["2026-10-04", 23], ["2026-10-05", 3], ["2026-10-05", 4], ["2026-11-30", 1]]) {
      db.rows.push({ day, hour, tool: "search_gear", query: "q", result_count: 1, empty_result: 0 });
    }
    await worker.scheduled({ scheduledTime: Date.parse("2026-12-03T03:17:00Z"), cron: "17 3 * * *" }, { ...env, SEARCH_LOG: db }, fakeCtx());
    assert.deepEqual(db.statements, [
      { sql: PURGE_SQL, values: ["2026-10-05", 4] },
      { sql: PURGE_RECORD_SQL, values: ["2026-12-03T03:17:00.000Z", 3, "2026-10-05T03:17:00.000Z"] },
    ]);
    assert.deepEqual(db.rows.map((r) => `${r.day} ${r.hour}`), ["2026-10-05 4", "2026-11-30 1"]);
  });

  // A D1 stand-in that runs the real SQL on an in-memory SQLite database (node:sqlite),
  // with the tables made from site/sql/search_log.sql.
  async function sqliteD1() {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(":memory:");
    db.exec(await readFile(path.join(SITE, "sql", "search_log.sql"), "utf8"));
    return {
      db,
      prepare(sql) {
        const stmt = db.prepare(sql);
        return {
          bind: (...values) => ({
            run: async () => ({ success: true, meta: { changes: Number(stmt.run(...values).changes) } }),
          }),
        };
      },
      all: () => db.prepare("SELECT day, hour, query FROM search_log ORDER BY day, hour").all().map((r) => ({ ...r })),
    };
  }

  const HOUR = 3600000;
  const DAY = 24 * HOUR;
  // Inserts a row whose day and hour begin `ms` before `now`.
  function seed(d1, now, ms, query) {
    const at = new Date(Math.floor((now - ms) / HOUR) * HOUR);
    d1.db.prepare(
      "INSERT INTO search_log (day, hour, tool, query, result_count, empty_result) VALUES (?1, ?2, 'search_gear', ?3, 1, 0)",
    ).run(at.toISOString().slice(0, 10), at.getUTCHours(), query);
  }

  test("expired query text is deleted from storage, not just left out of reports", async () => {
    const d1 = await sqliteD1();
    const testEnv = { ...env, SEARCH_LOG: d1 };
    const ctx = fakeCtx();
    const { res } = await callTool("search_gear", { query: "old private words" }, testEnv, ctx);
    assert.equal(res.status, 200);
    await ctx.settle();
    // Move the logged row back to a day long past, as if it were written then.
    d1.db.prepare("UPDATE search_log SET day = ?1").run("2026-08-01");
    await callTool("search_gear", { query: "recent words" }, testEnv, ctx);
    await ctx.settle();
    assert.deepEqual(d1.all().map((r) => r.query), ["old private words", "recent words"]);
    await worker.scheduled({ scheduledTime: Date.now(), cron: "17 3 * * *" }, testEnv);
    assert.deepEqual(d1.all().map((r) => r.query), ["recent words"]);
    const left = d1.db.prepare("SELECT COUNT(*) AS n FROM search_log WHERE query LIKE '%private%'").get();
    assert.equal(left.n, 0, "the expired text is gone from the table");
  });

  test("on the real SQL, a row just over 59 days old is deleted and one just under survives", async () => {
    const d1 = await sqliteD1();
    const now = Date.parse("2026-12-03T03:17:00Z");
    seed(d1, now, 59 * DAY + 1 * 60000, "just over 59 days");
    seed(d1, now, 59 * DAY - 1 * HOUR, "just under 59 days");
    await worker.scheduled({ scheduledTime: now, cron: "17 3 * * *" }, { ...env, SEARCH_LOG: d1 });
    assert.deepEqual(d1.all().map((r) => r.query), ["just under 59 days"]);
  });

  test("one cron run catches up after missed runs: only rows under 59 days old remain", async () => {
    const d1 = await sqliteD1();
    const now = Date.parse("2026-12-03T03:17:00Z");
    for (const age of [58, 60, 89, 91, 120, 400]) seed(d1, now, age * DAY, `${age} days old`);
    await worker.scheduled({ scheduledTime: now, cron: "17 3 * * *" }, { ...env, SEARCH_LOG: d1 });
    assert.deepEqual(d1.all().map((r) => r.query), ["58 days old"]);
    const record = { ...d1.db.prepare("SELECT * FROM search_log_purge").get() };
    assert.deepEqual(record, {
      id: 1, last_purge_utc: "2026-12-03T03:17:00.000Z", rows_deleted: 5, cutoff_utc: "2026-10-05T03:17:00.000Z",
    });
    // The next run replaces the record, so the table keeps one row. By then the 58-day row
    // is 59 days and some minutes old, so it goes too.
    await worker.scheduled({ scheduledTime: now + DAY, cron: "17 3 * * *" }, { ...env, SEARCH_LOG: d1 });
    const rows = d1.db.prepare("SELECT last_purge_utc, rows_deleted FROM search_log_purge").all().map((r) => ({ ...r }));
    assert.deepEqual(rows, [{ last_purge_utc: "2026-12-04T03:17:00.000Z", rows_deleted: 1 }]);
    assert.deepEqual(d1.all(), []);
  });

  test("the weekly totals show last_purge_utc and the oldest row's age, so a missed purge stands out", async () => {
    const d1 = await sqliteD1();
    const weekly = await readFile(path.join(SITE, "sql", "weekly_totals.sql"), "utf8");
    const now = Date.now();
    for (const [age, tool, count] of [[1, "search_gear", 3], [2, "search_gear", 0], [3, "kit_for_task", 0], [75, "search_gear", 2]]) {
      const at = new Date(now - age * DAY);
      d1.db.prepare(
        "INSERT INTO search_log (day, hour, tool, query, result_count, empty_result) VALUES (?1, 5, ?2, 'private words', ?3, ?4)",
      ).run(at.toISOString().slice(0, 10), tool, count, count ? 0 : 1);
    }
    const read = () => d1.db.prepare(weekly).all().map((r) => ({ ...r }));
    // No purge has run, and a 75-day-old row is still there: the report shows both.
    let rows = read();
    assert.deepEqual(rows.map((r) => r.successful_mcp_searches), [
      "kit_for_task", "search_gear", "all successful MCP searches (search_gear and kit_for_task)",
    ]);
    const all = rows[2];
    assert.equal(all.searches, 3);
    assert.equal(all.empty_results, 2);
    assert.equal(all.empty_rate, 0.667);
    assert.ok(rows.every((r) => r.last_purge_utc === null), "no purge recorded");
    assert.ok(rows.every((r) => r.oldest_row_age_days >= 74), "the old row shows");
    for (const r of rows) assert.ok(!JSON.stringify(r).includes("private"), "no query text in the report");
    // After a purge, the time shows and the oldest row is under 60 days old.
    await worker.scheduled({ scheduledTime: now, cron: "17 3 * * *" }, { ...env, SEARCH_LOG: d1 });
    rows = read();
    assert.ok(rows.every((r) => r.last_purge_utc === new Date(now).toISOString()));
    assert.ok(rows.every((r) => r.oldest_row_age_days < 60));
  });

  test("the cron does nothing without the binding", async () => {
    await worker.scheduled({ scheduledTime: Date.now(), cron: "17 3 * * *" }, env, fakeCtx());
    await worker.scheduled({ scheduledTime: Date.now(), cron: "17 3 * * *" }, {}, fakeCtx());
  });

  test("wrangler.jsonc leaves the database binding commented out, keeps the cron and turns off invocation logs", async () => {
    const text = await readFile(path.join(SITE, "wrangler.jsonc"), "utf8");
    const config = JSON.parse(text.split("\n").filter((line) => !/^\s*\/\//.test(line)).join("\n"));
    assert.equal(config.d1_databases, undefined, "no active D1 binding in the default deploy");
    assert.match(text, /^\s*\/\/\s*"binding": "SEARCH_LOG",$/m, "the binding is there as a commented example");
    assert.match(text, /REPLACE-WITH-D1-DATABASE-ID-CREATED-BY-A-HUMAN/);
    assert.match(text, /NOT CREATED YET/);
    assert.equal(config.triggers.crons.length, 1);
    const [minute, hour, dom, month, dow] = config.triggers.crons[0].split(" ");
    assert.ok(/^\d+$/.test(minute) && /^\d+$/.test(hour), "a fixed time each day");
    assert.deepEqual([dom, month, dow], ["*", "*", "*"], "every day");
    assert.deepEqual(config.observability, { enabled: true, redact_query_string: true, logs: { invocation_logs: false } });
  });

  test("the Worker writes nothing to the console", async () => {
    for (const file of await readdir(path.join(SITE, "worker"))) {
      const source = await readFile(path.join(SITE, "worker", file), "utf8");
      assert.ok(!/\bconsole\s*\./.test(source), `${file} has no console calls`);
    }
  });

  test("MCP callers are told at discovery that query text is stored and deleted within 60 days", async () => {
    assert.match(LOG_NOTICE, /search_gear and kit_for_task/);
    assert.match(LOG_NOTICE, /Nothing that identifies the caller is stored/);
    assert.match(LOG_NOTICE, /deleted from the live table within 60 days/);
    assert.ok(!/[\u2013\u2014]/.test(LOG_NOTICE), "no en or em dashes");
    const init = (await legacy("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } })).json;
    assert.ok(init.result.instructions.includes(LOG_NOTICE));
    const discover = (await modern("server/discover")).json;
    assert.ok(discover.result.instructions.includes(LOG_NOTICE));
    const tools = (await legacy("tools/list")).json.result.tools;
    for (const name of ["search_gear", "kit_for_task"]) {
      assert.ok(tools.find((t) => t.name === name).description.endsWith(LOG_NOTICE), name);
    }
    for (const name of ["get_gear", "list_categories", "list_skills", "recommend_stack"]) {
      assert.ok(!tools.find((t) => t.name === name).description.includes(LOG_NOTICE), `${name} is not logged`);
    }
    const page = await (await call("/mcp")).text();
    assert.match(page, /changes nothing in the catalog\. It stores the text of each search_gear and kit_for_task call/);
    assert.match(page, /deleted from the live table within 60 days/);
  });

  test("the schema matches what the Worker writes, and the weekly report reads no query text", async () => {
    const schema = await readFile(path.join(SITE, "sql", "search_log.sql"), "utf8");
    const body = /CREATE TABLE IF NOT EXISTS search_log \(([\s\S]*?)\n\);/.exec(schema)[1];
    const columns = body.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("--")).map((l) => l.split(" ")[0]);
    assert.deepEqual(columns, ["day", "hour", "tool", "query", "result_count", "empty_result"]);
    assert.match(schema, /length\(query\) <= 200/);
    const purge = /CREATE TABLE IF NOT EXISTS search_log_purge \(([\s\S]*?)\n\);/.exec(schema)[1];
    assert.ok(!/query/.test(purge), "the purge record holds no query text");
    const weekly = await readFile(path.join(SITE, "sql", "weekly_totals.sql"), "utf8");
    const sqlOnly = weekly.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    assert.ok(!/\bquery\b/.test(sqlOnly), "the weekly totals do not select query text");
    assert.match(weekly, /successful MCP searches \(search_gear and kit_for_task\)/);
  });
});
