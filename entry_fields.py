"""Five optional fields on a Gearlist entry, and the checks build.py and site/build_site.py run on them.

    tasks    list of plain-words tasks the tool suits, for example "scrape a website into Markdown"
    connect  list of ways to connect, one per item: an MCP URL, a CLI command or an API
    cost     the free tier and paid prices from the official page, or "Unverified."
    auth     whether a sign-in or a key is needed, and which
    links    list of extra official https URLs; the canonical link stays in `url`

All five are optional. `connect` is reference text: its commands and URLs are not instructions
for Gearlist or a caller to run. `auth` names the credential type or environment variable, never a
value; check() refuses text that looks like a key or token in any of the five, and any URL with
a user name, a password or a credential-like query parameter. `access_notes` stays for caveats only: what the tool can reach, what it
stores, what it costs you in risk. Search indexes keep the short set of fields; these appear in
the full body (llms-full.txt, the entry page and its Markdown copy) and in get_gear.

    check(entries)  -> list of problems; the builds refuse to run when it is not empty
    present(e)      -> [(key, label, value)] for the fields an entry has, in display order
"""
import math
import re
from urllib.parse import unquote_plus, urlsplit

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


# Query or fragment parameter names that carry a credential. Matched without case.
CREDENTIAL_PARAMS = {
    "key", "api_key", "apikey", "token", "access_token", "auth", "secret", "password", "pass", "sig",
    "signature", "client_secret", "session",
}
CREDENTIAL_PARTS = ("key", "token", "secret", "password")
HOSTNAME = re.compile(r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}")
# Any URL inside free text, such as a connect command.
URL_IN_TEXT = re.compile(r"[A-Za-z][A-Za-z0-9+.-]*://[^\s'\"<>]+")


# Any name=value pair in raw text, at the start or after ? & ; # or /, with or without a URL
# scheme around it, so "host/x?token=abc" and "?a=1;token=abc" are both caught.
PAIR_IN_TEXT = re.compile(r"(?:^|[?&;#/])([^=?&;#/\s'\"<>]+)=")


def _decoded(name):
    """The name percent-decoded until it stops changing (up to 3 rounds, for double encoding)."""
    for _ in range(3):
        plain = unquote_plus(name)
        if plain == name:
            break
        name = plain
    return name


def _credential_param(name):
    # Decode first, so "api%5Fkey" or "%74oken" is read as written. Then keep only what follows
    # the last ? or /, so "x?token" or "path/token" is read as "token".
    name = re.split(r"[?/]", _decoded(name))[-1].strip().lower()
    return name in CREDENTIAL_PARAMS or any(part in name for part in CREDENTIAL_PARTS)


def _params(section):
    """Parameter names in a query or fragment, split on both & and ;."""
    return [piece.split("=", 1)[0] for piece in re.split(r"[&;]", section) if "=" in piece]


def credential_pair_in_text(text):
    """True when the raw text holds a name=value pair whose name looks like a credential."""
    return any(_credential_param(m.group(1)) for m in PAIR_IN_TEXT.finditer(text))


def url_problem(url, https_only=False):
    """Why a URL may not be published, or None. Never quotes the URL."""
    try:
        parts = urlsplit(url)
        host = parts.hostname
        parts.port  # raises on a bad port
    except ValueError:
        return "is not a valid URL"
    if https_only and parts.scheme != "https":
        return "must use https"
    if "@" in parts.netloc:
        return "has a user name or password before the host; leave credentials out"
    if https_only and (not host or host == "localhost" or not HOSTNAME.fullmatch(host)):
        return "needs a public host name with a dot, not localhost or an IP address"
    for section in (parts.query, parts.fragment):
        for name in _params(section):
            if _credential_param(name):
                return "has a query parameter whose name looks like a credential; leave it out"
    return None


def _item_problems(where, text, limit, key):
    """Problems with one text item. `where` names the entry, field and item, never the text."""
    if not isinstance(text, str):
        return [f"{where} must be text, not {type(text).__name__}"]
    problems = []
    if not text.strip():
        problems.append(f"{where} is empty")
    elif text != text.strip():
        problems.append(f"{where} has spaces at an end")
    if NOT_ONE_LINE.search(text):
        problems.append(f"{where} must be one line of text")
    if len(text) > limit:
        problems.append(f"{where} is {len(text)} characters, over {limit}")
    if DASHES.search(text):
        problems.append(f"{where} has an en or em dash; use a comma, colon or full stop")
    what = looks_like_secret(text)
    if what:
        problems.append(f"{where} seems to hold {what}. Name the credential or its environment variable, never its value")
    if key == "links":
        if not URL.fullmatch(text):
            problems.append(f"{where} must be one https URL with no spaces")
        else:
            why = url_problem(text, https_only=True)
            if why:
                problems.append(f"{where} {why}")
    else:
        for found in URL_IN_TEXT.findall(text):
            why = url_problem(found)
            if why:
                problems.append(f"{where} holds a URL that {why}")
    # On the whole item, with or without a scheme, and wherever a quote falls.
    if credential_pair_in_text(text):
        problems.append(f"{where} holds a name=value pair whose name looks like a credential; leave it out")
    return problems


def check(entries):
    """Problems with the optional fields. Each names the entry id, the field and the item number
    (from 1), and never repeats the field's text, which may hold a secret."""
    problems = []
    for e in entries:
        name = e.get("id", "?")
        for key, (_, kind, most, limit) in FIELDS.items():
            if key not in e:
                continue
            value = e[key]
            if kind == "text":
                problems += _item_problems(f"{name}: {key}", value, limit, key)
                continue
            if not isinstance(value, list) or not value:
                problems.append(f"{name}: {key} must be a non-empty list of text items")
                continue
            if len(value) > most:
                problems.append(f"{name}: {key} has {len(value)} items, over {most}")
            seen = {}
            for i, item in enumerate(value, 1):
                where = f"{name}: {key} item {i}"
                problems += _item_problems(where, item, limit, key)
                if not isinstance(item, str):
                    continue
                norm = item.strip().lower()
                if key == "links":
                    norm = norm.rstrip("/")
                    if norm == str(e.get("url", "")).strip().lower().rstrip("/"):
                        problems.append(f"{where} repeats url; the canonical link stays in url only")
                if norm in seen:
                    problems.append(f"{where} repeats item {seen[norm]}")
                else:
                    seen[norm] = i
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
