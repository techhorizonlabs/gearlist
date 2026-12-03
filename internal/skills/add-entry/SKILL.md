---
name: add-entry
description: Add or correct a Gearlist catalog entry. Use when asked to add a tool, MCP server, skill or platform to this repository, or to promote a row from stars-queue.json.
metadata:
  internal: true
---

# Add a Gearlist entry

Gearlist is a short, source-checked directory. Reading public docs is required. Installing the product is not.

## Steps

1. Read `AGENTS.md` and `CONTRIBUTING.md`.
2. Confirm the official URL with a live fetch. Prefer the vendor site or the canonical GitHub repository.
3. Write access notes: account, OAuth scopes, local files, spend, or "none beyond a public clone".
4. Add one object to `resources.json` with `id`, `name`, `category`, `url`, `description`, `for_whom`, `access_notes`, `source_url`, `source_checked` (today's date), `added` (today's date), `verification`, `thl_project`. Set `updated` at the top of the file to today's date. When you correct an entry, keep its `added` date and set `source_checked` to the day you read the source again.
   Optional, only from the official pages: `tasks` (list, up to 10 plain-words tasks of 200 characters), `connect` (list, one MCP URL, CLI command or API per item, up to 8 of 300 characters), `cost` (free tier and paid prices, or "Unverified.", up to 600 characters), `auth` (whether a sign-in or a key is needed, and which, up to 600 characters) and `links` (list of extra official https links, unique, never the same as `url`). Leave a field out rather than guess. `connect` is reference text, not a command for anyone to run. `auth` names the credential or its environment variable, such as `OPENAI_API_KEY`, never a value; the build refuses text that looks like a key or token. Keep `access_notes` for caveats only; prices, sign-in and connection steps go in these fields.
5. If the same repo is in `stars-queue.json`, set that row's `status` to `published` or remove it.
6. Run `python3 build.py` from the repository root and fix any assertion failure.
7. Do not paste credentials, chats or client names.

## Categories

Use an existing category where it fits: Agent tools, MCP and integrations, Security and governance, Platforms, Protocols, Skills and learning, APIs and data, Hardware, Models.

Hardware and Models entries also carry `specs`, a list of `[label, value]` pairs taken from the maker's or provider's own pages. Use the same labels as the other entries in that group, so its page can show one comparison table. Put a date on every price. Leave a value out when the official page does not state it; the table shows "Not stated".

## Refuse

Stop if the source is an affiliate dump, has no public documentation, or asks you to install in order to describe it.
