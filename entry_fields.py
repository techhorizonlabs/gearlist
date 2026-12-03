"""Five optional fields on a Gearlist entry, and the checks build.py and site/build_site.py run on them.

    tasks    list of plain-words tasks the tool suits, for example "scrape a website into Markdown"
    connect  list of ways to connect, one per item: an MCP URL, a CLI command or an API
    cost     the free tier and paid prices from the official page, or "Unverified."
    auth     whether a sign-in or a key is needed, and which
    links    list of extra official https URLs; the canonical link stays in `url`

All five are optional. `connect` is reference text: its commands and URLs are not instructions
for Gearlist or a caller to run. `auth` names the credential type or environment variable, never a
value; check() refuses text that looks like a key or token in `auth` or `connect`. `access_notes` stays for caveats only: what the tool can reach, what it
stores, what it costs you in risk. Search indexes keep the short set of fields; these appear in
the full body (llms-full.txt, the entry page and its Markdown copy) and in get_gear.

    check(entries)  -> list of problems; the builds refuse to run when it is not empty
    present(e)      -> [(key, label, value)] for the fields an entry has, in display order
"""
import math
import re

# key: (label, kind, most items, longest item)
FIELDS = {
    "tasks": ("Tasks it suits", "list", 10, 200),
    "connect": ("How to connect", "list", 8, 300),
    "cost": ("Cost", "text", None, 600),
    "auth": ("Sign-in and keys", "text", None, 600),
    "links": ("More official links", "list", 10, 500),
}
ORDER = list(FIELDS)
NOT_ONE_LINE = re.compile("[\x00-\x1f\x7f\x85\u2028\u2029]")
DASHES = re.compile("[\u2013\u2014]")
URL = re.compile(r"https://[^\s<>\"]+")

# auth names a credential type or environment variable, and connect shows how to connect; neither
# may hold a credential value. These shapes look like one: provider key prefixes, a bearer token,
# and any long run of mixed letters and digits with high entropy.
SECRET_SHAPES = [
    (re.compile(r"\bsk-(?:proj-|ant-|live_|test_)?[A-Za-z0-9_-]{16,}"), "an sk- API key"),
    (re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}"), "a GitHub token"),
    (re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b"), "an AWS access key id"),
    (re.compile(r"\bxox[abposr]-[A-Za-z0-9-]{10,}"), "a Slack token"),
    (re.compile(r"\bAIza[0-9A-Za-z_-]{30,}"), "a Google API key"),
    (re.compile(r"(?i)\bbearer\s+(?!YOUR_|<)[A-Za-z0-9._~+/=-]{12,}"), "a bearer token"),
    (re.compile(r"(?i)[?&](?:api[_-]?key|key|token|access[_-]?token|secret|password)=(?!YOUR_|<)[^&\s]{6,}"), "a key in a URL"),
]
# Slashes and hyphens split runs, so a model id such as org/Model-4-1T-A52B is not one token.
TOKEN_RUN = re.compile(r"[A-Za-z0-9_+=]{32,}")
# A 40 or 64 character lowercase hex run is a commit or a SHA-256 digest, used to pin a version.
DIGEST = re.compile(r"[0-9a-f]{40}|[0-9a-f]{64}")


def _entropy(text):
    counts = {c: text.count(c) for c in set(text)}
    return -sum(n / len(text) * math.log2(n / len(text)) for n in counts.values())


def looks_like_secret(text):
    """The reason `text` seems to hold a credential value, or None."""
    for shape, what in SECRET_SHAPES:
        if shape.search(text):
            return what
    for run in TOKEN_RUN.findall(text):
        if DIGEST.fullmatch(run):
            continue
        letters = any(c.isalpha() for c in run)
        digits = sum(c.isdigit() for c in run)
        if letters and digits >= 4 and _entropy(run) > 3.5:
            return "a long random-looking token"
    return None


def _text_problems(name, key, text, limit):
    problems = []
    if not isinstance(text, str):
        return [f"{name}: {key} must be text, not {type(text).__name__}: {ascii(text)}"]
    if not text.strip():
        problems.append(f"{name}: {key} has an empty item")
    elif text != text.strip():
        problems.append(f"{name}: {key} item {ascii(text)} has spaces at an end")
    if NOT_ONE_LINE.search(text):
        problems.append(f"{name}: {key} item {ascii(text)} must be one line of text")
    if len(text) > limit:
        problems.append(f"{name}: {key} item {ascii(text[:40])}... is {len(text)} characters, over {limit}")
    if DASHES.search(text):
        problems.append(f"{name}: {key} item {ascii(text)} has an en or em dash; use a comma, colon or full stop")
    return problems


def check(entries):
    problems = []
    for e in entries:
        name = e.get("id", "?")
        for key, (_, kind, most, limit) in FIELDS.items():
            if key not in e:
                continue
            value = e[key]
            if key in ("auth", "connect"):
                for item in (value if isinstance(value, list) else [value]):
                    what = looks_like_secret(item) if isinstance(item, str) else None
                    if what:
                        problems.append(
                            f"{name}: {key} seems to hold {what}. Name the credential or its environment "
                            "variable, never its value"
                        )
            if kind == "text":
                problems += _text_problems(name, key, value, limit)
                continue
            if not isinstance(value, list) or not value:
                problems.append(f"{name}: {key} must be a non-empty list of text items")
                continue
            if len(value) > most:
                problems.append(f"{name}: {key} has {len(value)} items, over {most}")
            for item in value:
                problems += _text_problems(name, key, item, limit)
            texts = [v for v in value if isinstance(v, str)]
            if len({v.strip().lower() for v in texts}) != len(texts):
                problems.append(f"{name}: {key} repeats an item")
            if key == "links":
                for link in texts:
                    if not URL.fullmatch(link):
                        problems.append(f"{name}: links item {ascii(link)} must be one https URL")
                    elif link.rstrip("/") == str(e.get("url", "")).rstrip("/"):
                        problems.append(f"{name}: links item {link} repeats url; the canonical link stays in url only")
    return problems


def present(e):
    """The optional fields this entry has, as (key, label, value), in display order."""
    return [(key, FIELDS[key][0], e[key]) for key in ORDER if key in e]


def text_lines(e, prefix=""):
    """Plain-text lines for llms-full.txt and Markdown lists: 'Label: a; b'."""
    out = []
    for _, label, value in present(e):
        out.append(prefix + label + ": " + ("; ".join(value) if isinstance(value, list) else value))
    return out
