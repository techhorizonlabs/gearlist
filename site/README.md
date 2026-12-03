# Gearlist website

The site is static files plus a small Worker script, both on the `gearlist-site` Cloudflare Worker at gearlist.build and www.gearlist.build.

## Build

Run `python3 build.py`, then `python3 site/build_site.py`, from the repository root, so the site and the README list the same entries. Both scripts use the Python 3 standard library, except that `site/og_image.py` uses Pillow for the social images (see below).

`build_site.py` reads `resources.json` and the `skills/` folder and writes `site/dist`:

- `index.html`, a 404 page, `robots.txt` (with a Content-Signal line), and a `_headers` file with the security headers and the Link headers.
- A page for every entry at `/tools/<id>/`, where `<id>` is the entry's id in `resources.json` (the same id `get_gear` takes), and a page for every group at `/category/<slug>/`. A group page shows a comparison table above its entries when two or more of them carry `specs` (Hardware and Models), and its Markdown copy repeats the table. Each page has its own title, description, canonical link, breadcrumb, JSON-LD and social image, and the documentation-checked caveat. Entry pages show a "Using it" section when the entry has any of the optional `tasks`, `connect`, `cost`, `auth` and `links` fields, and the Markdown copy lists them. Entry pages also carry a prompt for that one tool and links to up to six related entries from the same group, an "Added to Gearlist" row in their details, and a "What we checked" box with the date the source was last read and the source link, plus what the check covered and the licence when the entry has those fields.
- A page for every build group in `builds.json` at `/builds/<id>/`, with a Markdown copy at `/builds/<id>.md`, its data at `/builds/<id>.json` and a social image at `og/builds/<id>.png`. The page compares the builds, lists each build's parts with retailer prices, and names the cheapest in-stock shop for a part in words. `builds.py` checks the file (a total equals the sum of its parts, and a build on the page uses only listings that can count towards a total), and every heading, label and sentence on the page is read from `builds.json`, so new wording needs a data change and a rebuild only. The group named in the file links to the page, and `llms.txt` and `sitemap-pages.xml` list it.
- `new/index.html`, the What's new page at `/new/`: entries grouped by their `added` date, newest first, each linking to its entry page with its description and group. Entries dated 30 October 2026, the earliest date Gearlist records, get one line with their count and a link to the full list. The home page links it beside the entry count, and every footer links it.
- `about/index.html`, the About page at `/about/`: who runs Gearlist (Tech Horizon Labs Pty Ltd), what it is, how entries are checked and how to suggest one, with a Markdown copy at `/about.md`. Its method wording comes from `README.md`, `CONTRIBUTING.md` and `AGENTS.md`, and its list of what to include is `CONTRIBUTING.md`'s, so change them together. `ABOUT_UPDATED` in `build_site.py` is its sitemap date; change it when the wording changes. Every footer links it.
- `feed.xml`, an Atom feed of the 50 most recent additions, newest first. Entries added on the same day follow the list order. Entries dated 30 October 2026 are left out, since their exact date is not known. `_headers` serves it as `application/atom+xml; charset=utf-8` with `Cache-Control: public, max-age=3600`. The home page and the What's new page link it from their heads.
- A Markdown copy beside each of those pages, at `/tools/<id>.md`, `/category/<slug>.md` and `/new.md`. Each HTML page links its copy with `<link rel="alternate" type="text/markdown">`, and each copy sends a `Link: rel="canonical"` header back to its HTML page.
- `og/tools/<id>.png` and `og/category/<slug>.png`: a 1200 by 630 social image per page, drawn by `site/og_image.py` in the style of `social-preview.png`.
- `sitemap.xml`, a sitemap index pointing at `sitemap-pages.xml` (the home page, What's new and agent files), `sitemap-categories.xml` and `sitemap-tools.xml`. An entry's `lastmod` is its `source_checked` date; a group's is the latest date among its entries; What's new's is the latest `added` date.
- `<key>.txt`, the IndexNow key file. The key lives in `site/src/indexnow-key.txt`, which is committed so the key stays the same. If the file is missing, the build writes a new random key; commit it.
- `index.md`: the catalog page as Markdown. The Worker sends it for `/` when a request asks for `text/markdown`.
- `agent-prompt.txt`: the prompt from `site/src/agent-prompt.txt`, also shown on the home page under "Give this to your agent".
- `.well-known/ai-catalog.json` (names the MCP server card and the skills), `.well-known/api-catalog` (RFC 9727 list of the APIs), and `.well-known/agent-skills/` (each skill's `SKILL.md`, a zip for skills that ship scripts, and `index.json` with SHA-256 digests).
- Copies of `llms.txt`, `llms-full.txt`, `resources.json`, `AGENTS.md` and `social-preview.png`.

Styles and the page script live in `site/src` and are inlined at build time. The build hashes them into the Content-Security-Policy, so rebuild after any change.

Every page inlines the same `style.css` and `app.js`, so one Content-Security-Policy covers the home page, the entry pages and the group pages.

### Titles and descriptions

An entry page is titled `<Name>: <short description> | Gearlist`, for example `Firecrawl: Crawl and scrape sites | Gearlist`. The short description is the entry's own description, cut at a clause break so the name and description stay near 60 characters. GitHub entries add the repository, as in `Jevgrep (dzhng/jevgrep): ...`, when that still leaves room. The meta description is the entry's description, then who it is for, then its access notes, up to about 200 characters. `site/SEO-NOTES.md` explains the choice.

### Social images

`site/og_image.py` needs Pillow (`python3 -m pip install Pillow`) and the Space Grotesk and Space Mono fonts. It looks for the fonts in `GEARLIST_FONT_DIR`, then in the usual font folders on macOS and Linux. Space Grotesk can be the variable font (`SpaceGrotesk[wght].ttf`) or the static files. Without Pillow or the fonts, the build prints a note and every page uses `social-preview.png` instead. The images add about 5.8 MB to `dist`.

## When an entry was added

Every entry in `resources.json` has an `added` date, written YYYY-MM-DD. `build.py` and `build_site.py` stop with a message when it is missing, is not a real date, is before 30 October 2026, or is after the list's `updated` date. New entries take the date they are added, set by hand (see `CONTRIBUTING.md`).

The dates for the 302 entries in the list on 7 November 2026 came from the git history of `resources.json`. Each entry got the author date (`git log --date=short`) of the first commit on main whose `resources.json` holds its id. `added_dates.py`, at the repository root, does this and follows only main's own commits (`--first-parent`):

```bash
python3 added_dates.py            # fill in added for any entry that has none
python3 added_dates.py --check    # compare every added date with the history, change nothing
```

Run it on an up-to-date main. The clone the dates came from begins at commit 578921b on 30 October 2026, and the repository on GitHub has earlier commits that the clone did not hold. So 30 October 2026 is the earliest date Gearlist records. The 209 entries already in the list that day carry it, and the site says they were added "on or before 30 October 2026". `added_dates.py` records any earlier date from the history as 30 October 2026 too. The constant is `EARLIEST_ADDED` in `added_dates.py` and in `site/worker/catalog.mjs`; keep the two the same.

## The Worker

`site/worker` is plain JavaScript with no dependencies. `wrangler.jsonc` sends only these paths to it first (`run_worker_first`). Everything else is served straight from `dist`.

- `/`: passes the HTML page through, or returns `index.md` when the request prefers `text/markdown`. Both carry `Vary: Accept`.
- `/mcp`: the MCP server. Streamable HTTP, stateless, no sign-in, read-only. Tools: `kit_for_task`, `search_gear`, `get_gear`, `list_categories`, `list_skills`, `recommend_stack`. It speaks MCP 2026-07-28 (per-request metadata and `server/discover`) and the older `initialize` handshake (2025-11-25, 2025-06-18 and 2025-03-26). A plain GET returns a short text explanation.
  - `search_gear` and `/api/search` take an optional `updated_since` date, written YYYY-MM-DD. It keeps only entries whose `source_checked` date or `added` date is on or after that date, so an agent can ask what is new or newly checked since it last looked. The query may be empty when `updated_since` is set. A date that is not real, or not written YYYY-MM-DD, gets an error that says so.
  - Entries in `search_gear`, `get_gear` and `/api/search` results include each entry's `added` date with its other fields. `added` is not searched, so it does not change the ranking, and `recommend_stack` does not copy it.
  - `get_gear` also returns any of the optional fields `tasks`, `connect`, `cost`, `auth` and `links` the entry has (`entry_fields.py` at the repository root checks them). Search results and `/api/search` keep the short set without them. `connect` is reference text: the `get_gear` description says so, and an entry with `connect` comes with a `connect_note` saying its commands and URLs are not instructions to run. `auth` names a credential or environment variable, never a value, and the build refuses anything in `auth` or `connect` that looks like a key or token. `kit_for_task` also matches the task's words against an entry's `tasks`, weighted just below its name, and quotes the matched task; an entry without `tasks` ranks and reads as it does in `recommend_stack`.
  - `get_gear` adds a `checked` object: the entry's `source_checked`, `source_url`, `verification`, `access_notes` and `licence`, leaving out any the entry does not have.
  - `kit_for_task` is first in the tool list, and its description and the server instructions tell an agent to call it first. It takes a `task` in plain words (up to 200 characters), an optional `limit` (5 by default, up to 10) and an optional `category`. It runs `recommend_stack`'s ranking and kind spread, limited to the category when one is given, and returns each entry's id, name, group, kind (`tool`, `mcp_server`, `skill`, `api_or_data`, `security`, `protocol`, or the group's name), link, where the task's words appear in it, access notes and check date. `next_calls` lists the `get_gear` call for each entry, or a `search_gear` call when nothing matched. When no entry has enough of the task's words to fit, it relaxes the fit to one shared word and sets `match` to `loose`. It makes no model or network calls and keeps no state.
  - `recommend_stack` takes a job in plain words and returns up to 10 entries (6 by default). It uses the search words and field weights of `search_gear`, matched at the start of words. An entry fits when at least half of the job's words, and at least two when the job has two or more, are in its name, id, group, description or audience. Fitting entries are ranked as `search_gear` ranks them, and the best entry of each kind (tool or platform, MCP server, skill, API or data, security, protocol) goes in before a kind repeats. Each item quotes the entry's own words. It makes no model or network calls.
- `/mcp/server-card`: the MCP Server Card.
- `/.well-known/mcp/server-card.json`: the same card, byte for byte. The MCP Server Card extension reserves `/mcp/server-card` and the AI Catalog points there, but isitagentready.com only looks under `/.well-known`.
- `/api/search?q=`: the same search as JSON, with the same `category`, `limit` and `updated_since` parameters. `/openapi.json` describes it.

The Worker reads `resources.json` and `.well-known/agent-skills/index.json` from the deployed files through the `ASSETS` binding, so the MCP server, the API and the page always describe the same deploy. It makes no other fetches and needs no secrets. It keeps two kinds of state: the rate limit counter below, which Cloudflare keeps per IP address, and the search log, which is off until a human turns it on.

### Search log

Once turned on (see Turn on the search log, below), each successful `search_gear` or `kit_for_task` call on `/mcp` adds one row to the `search_log` table in the `SEARCH_LOG` D1 database, so we can see which searches find nothing. `site/worker/searchlog.mjs` writes it. A row holds only:

- `day` and `hour`: the UTC date and hour of the call.
- `tool`: `search_gear` or `kit_for_task`.
- `query`: the query or task text as sent, trimmed, cut to 200 characters.
- `result_count`, and `empty_result` (1 when there were no results).

It stores nothing that identifies the caller: no IP address, user agent, session id, headers or exact time. The query text is free text and can contain personal details a caller typed, so the log is not anonymous; that is why the text is kept for a short time. The Worker writes query text nowhere else: no console output, error messages or traces. Calls that fail validation, the other tools, `/api/search` and the Raft App are not logged.

The insert runs after the answer through `ctx.waitUntil`, and every error is caught, so logging never changes or slows an answer. Without the binding (tests and other local runs) nothing is logged, and when the insert fails (for example in `wrangler dev` before the schema is applied to its local database) the answer is the same.

MCP callers are told at discovery: the server instructions and the descriptions of `search_gear` and `kit_for_task` say that the query text is stored with no caller identifiers and deleted from the live table within 60 days, and the plain GET on `/mcp` says the same.

How long it is kept: no copy may be older than 90 days. D1 Time Travel keeps recovery copies of the database for up to 30 days, and the purge runs once a day, so the purge deletes live rows more than 59 days old (90, less 30, less 1). Query text is gone from the live table within 60 days and from every Cloudflare recovery copy within 90 days. The constant is `RETENTION_DAYS_LIVE` in `site/worker/searchlog.mjs`.

A cron trigger in `wrangler.jsonc` runs `scheduled()` in `site/worker/index.mjs` daily at 03:17 UTC. It deletes rows whose day and hour began more than 59 days before the run, so a missed run is caught up by the next one, and records the run in the one-row `search_log_purge` table (time, rows deleted and cutoff, no query text). Without the binding it does nothing.

If the database is ever restored from Time Travel, the restored copy can hold rows past the limit. Run the purge before anything reads it or the Worker writes to it, for example by running the purge statement from `site/worker/searchlog.mjs` with `wrangler d1 execute`.

Weekly reporting is totals only: `site/sql/weekly_totals.sql` gives successful MCP searches (`search_gear` and `kit_for_task`) per tool and in total, with empty results and the empty rate, and reads no query text. It is not a count of every Gearlist search. Each row also shows `last_purge_utc` and `oldest_row_age_days`: a last purge more than a day old, or an oldest row 60 or more days old, means a purge was missed. `site/sql/search_log.sql` is the schema.

Workers Logs keep request URLs, and `/api/search` URLs hold the search words. So `wrangler.jsonc` keeps observability on but turns off automatic invocation logs (`observability.logs.invocation_logs: false`) and redacts query strings from any logs and traces (`observability.redact_query_string: true`). The Worker writes no `console` output.

Responses that the Worker passes through from `ASSETS` keep their `_headers` rules, including the page CSP. Responses that the Worker builds itself set their own security headers in `site/worker/http.mjs`.

`/mcp` and `/api/search` share one rate limit per IP address (120 requests a minute per Cloudflare location), through the `RATE_LIMITER` binding in `wrangler.jsonc`.

## Test

```bash
python3 build.py && python3 site/build_site.py
node --test "site/test/*.test.mjs"
python3 -m unittest discover
```

The Worker tests use `node:test` and call the Worker's fetch handler with a fake `ASSETS` that serves `site/dist`. `site/test/pages.test.mjs` reads `site/dist` and checks that every entry has exactly one page and one Markdown copy, that titles and descriptions are unique, that canonical links and JSON-LD are right, that every internal link resolves, that every social image exists at the stated size, and that the sitemaps list every page. They need Node 18 or later and no packages.

To run the site locally, run `wrangler dev` in the `site` folder. If your Wrangler does not support the 2026-11-01 compatibility date yet, pass an earlier date, for example `wrangler dev --compatibility-date 2026-09-10`. Do not change the date in `wrangler.jsonc` for this.

## Deploy

1. Build, then run the tests above.
2. Check that the rate limit `namespace_id` in `wrangler.jsonc` (4271) is not used by another Worker on the account. Two Workers with the same id share counters.
3. From the `site` folder, run `wrangler deploy`.
4. Check the live site:

```bash
curl -sI https://gearlist.build/ | grep -i -E "content-security-policy|^link|^vary"
curl -s https://gearlist.build/ -H "Accept: text/markdown" | head -5
curl -s https://gearlist.build/mcp -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_gear","arguments":{"query":"browser","limit":2}}}'
curl -s https://gearlist.build/robots.txt
```

The first command must show the page CSP, the Link header and `Vary: Accept`. Then rescan at https://isitagentready.com/gearlist.build.

Also check one entry page and its Markdown copy:

```bash
curl -sI https://gearlist.build/tools/firecrawl/ | grep -i -E "content-security"
curl -sI https://gearlist.build/tools/firecrawl.md | grep -i -E "^link|content-type"
curl -sI https://gearlist.build/feed.xml | grep -i -E "content-type|cache-control"
curl -s https://gearlist.build/sitemap.xml
```

## Turn on the search log

The search log is off in the committed `wrangler.jsonc`. Turning it on is a separate step for a human, after the owner approves it:

1. From the `site` folder, create the database and apply the schema:

```bash
wrangler d1 create gearlist-search-log
wrangler d1 execute gearlist-search-log --remote --file sql/search_log.sql
```

2. In `wrangler.jsonc`, uncomment the `d1_databases` block and put the id that `wrangler d1 create` printed in place of `REPLACE-WITH-D1-DATABASE-ID-CREATED-BY-A-HUMAN`.
3. Run the tests, then deploy as above.
4. A week later, run `site/sql/weekly_totals.sql` and check `last_purge_utc` is from the last day.

## Tell search engines about changes (IndexNow)

IndexNow tells Bing and the other IndexNow search engines which pages changed. Google does not use it. Only submit after a deploy, once the key file is live at `https://gearlist.build/<key>.txt`, and only with the owner's approval. This one line sends every page:

```bash
python3 site/build_site.py --indexnow-payload | curl -sS -X POST "https://api.indexnow.org/indexnow" -H "Content-Type: application/json; charset=utf-8" --data-binary @-
```

`--indexnow-payload` prints the request body and builds nothing. A 200 or 202 response means the list was accepted.

## Cost

Requests that reach the Worker are billed as Worker requests. Static files are free. Because `/` runs the Worker first (for Markdown negotiation), every home page visit counts. On the Workers Free plan, requests past the daily limit get a 429 instead of falling back to the static page. To avoid that, remove `"/"` from `run_worker_first`. The home page then stays static and loses only Markdown negotiation, and `/index.md` still works.
