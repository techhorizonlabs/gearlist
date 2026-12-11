"""The list of standards in standards/index.json, checked before either build uses it.

build.py lists the standards in llms.txt and site/build_site.py renders each one, and both take a
standard's id straight into file paths and links. So an id must be a unique lowercase slug: ASCII
letters and digits in hyphen-separated words, such as "office-ai-devices".
"""
import json
import re
from pathlib import Path

ID_PATTERN = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
FIELDS = ("id", "title", "description", "updated")


def check(data):
    """Returns a list of problems with the parsed index; an empty list means it is fine."""
    problems = []
    if not isinstance(data, dict) or not isinstance(data.get("standards"), list):
        return ['standards/index.json must be an object with a "standards" list.']
    seen = set()
    for n, item in enumerate(data["standards"], 1):
        if not isinstance(item, dict):
            problems.append(f"standard {n} must be an object.")
            continue
        for key in FIELDS:
            if not isinstance(item.get(key), str) or not item[key].strip():
                problems.append(f"standard {n} needs a non-empty string {key!r}.")
        sid = item.get("id")
        if isinstance(sid, str):
            if not ID_PATTERN.fullmatch(sid) or len(sid) > 80:
                problems.append(f"standard {n} has id {sid!r}: use lowercase letters, digits and single hyphens only.")
            elif sid in seen:
                problems.append(f"standard {n} repeats id {sid!r}.")
            seen.add(sid)
        updated = item.get("updated")
        if isinstance(updated, str) and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", updated):
            problems.append(f"standard {n} has updated {updated!r}: use YYYY-MM-DD.")
    return problems


def load(root):
    """Reads and checks standards/index.json under root. Returns [] when there is no index."""
    path = Path(root) / "standards" / "index.json"
    if not path.exists():
        return []
    data = json.loads(path.read_text(encoding="utf-8"))
    problems = check(data)
    if problems:
        raise SystemExit("standards/index.json: " + " ".join(problems))
    return data["standards"]
