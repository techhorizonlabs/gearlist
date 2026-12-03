"""The optional tasks, connect, cost, auth and links fields (entry_fields.py): the checks,
build.py refusing bad data, and where the fields show (llms-full.txt and the entry page).

Fixture entries only. No real entry is changed."""
import copy
import importlib.util
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import entry_fields  # noqa: E402

spec = importlib.util.spec_from_file_location("build_site", ROOT / "site" / "build_site.py")
build_site = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build_site)

BASE = {
    "id": "fixture",
    "name": "Fixture",
    "category": "Agent tools",
    "url": "https://example.com/",
    "description": "A test entry.",
    "for_whom": "Tests.",
    "access_notes": "Runs locally.",
    "source_url": "https://example.com/docs",
    "source_checked": "2026-11-07",
    "added": "2026-11-07",
    "thl_project": False,
}
GOOD = dict(
    BASE,
    tasks=["Turn meeting audio into notes", "Summarise a podcast episode"],
    connect=["https://example.com/mcp", "npx fixture-cli"],
    cost="Free tier of 10 hours a month; paid plans from US$10 a month.",
    auth="Needs an API key from the dashboard.",
    links=["https://example.com/pricing", "https://github.com/example/fixture"],
)


def problems(**fields):
    return entry_fields.check([dict(BASE, **fields)])


class CheckTest(unittest.TestCase):
    def test_good_entry_and_entry_without_fields_pass(self):
        self.assertEqual(entry_fields.check([GOOD, BASE]), [])
        self.assertEqual(problems(cost="Unverified."), [])
        self.assertEqual(problems(tasks=["x" * 200] * 1, connect=["y" * 300]), [])

    def test_bad_types(self):
        for fields, pattern in [
            ({"tasks": "one task"}, "tasks must be a non-empty list"),
            ({"tasks": []}, "tasks must be a non-empty list"),
            ({"connect": [3]}, "connect must be text"),
            ({"links": None}, "links must be a non-empty list"),
            ({"cost": ["Free"]}, "cost must be text"),
            ({"auth": 0}, "auth must be text"),
        ]:
            found = problems(**fields)
            self.assertTrue(any(pattern in p for p in found), (fields, found))

    def test_empty_and_untidy_text(self):
        self.assertIn("fixture: cost has an empty item", problems(cost="  "))
        self.assertTrue(any("spaces at an end" in p for p in problems(auth=" key ")))
        self.assertTrue(any("one line of text" in p for p in problems(tasks=["two\nlines"])))
        self.assertTrue(any("en or em dash" in p for p in problems(cost="Free \u2014 then paid")))

    def test_lengths_and_counts(self):
        self.assertTrue(any("over 200" in p for p in problems(tasks=["x" * 201])))
        self.assertTrue(any("over 300" in p for p in problems(connect=["x" * 301])))
        self.assertTrue(any("over 600" in p for p in problems(cost="x" * 601)))
        self.assertTrue(any("over 600" in p for p in problems(auth="x" * 601)))
        self.assertTrue(any("11 items, over 10" in p for p in problems(tasks=[f"task {i}" for i in range(11)])))
        self.assertTrue(any("9 items, over 8" in p for p in problems(connect=[f"cmd {i}" for i in range(9)])))
        self.assertTrue(any("repeats an item" in p for p in problems(tasks=["Same task", "same task"])))

    def test_links(self):
        self.assertTrue(any("must be one https URL" in p for p in problems(links=["http://example.com/docs"])))
        self.assertTrue(any("must be one https URL" in p for p in problems(links=["https://a.example b"])))
        self.assertTrue(any("repeats url" in p for p in problems(links=["https://example.com"])))
        self.assertTrue(any("repeats an item" in p for p in problems(links=["https://a.example/", "https://a.example/"])))


class SecretTest(unittest.TestCase):
    def test_auth_and_connect_refuse_credential_values(self):
        for key, value in [
            ("auth", "Use sk-proj-abcdefghijklmnop1234 as the key."),
            ("auth", "Token ghp_abcdefghijklmnopqrstuvwxyz0123"),
            ("auth", "Key id AKIAIOSFODNN7EXAMPLE"),
            ("auth", "xoxb-1234567890-abcdefghij"),
            ("auth", "AIzaSyA1234567890abcdefghijklmnopqrstu"),
            ("connect", ["curl -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9abc' https://api.example.com"]),
            ("connect", ["https://mcp.example.com/sse?api_key=abc123def456"]),
            ("connect", ["fixture login 9f8a7c6b5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0aZZ"]),
        ]:
            found = problems(**{key: value})
            self.assertTrue(any("never its value" in p and f"fixture: {key} seems to hold" in p for p in found), (value, found))

    def test_names_placeholders_ids_and_digests_pass(self):
        self.assertEqual(problems(
            auth="Needs OPENAI_API_KEY, or GITHUB_PERSONAL_ACCESS_TOKEN with the repo scope.",
            connect=[
                "claude mcp add --transport http linear https://mcp.linear.app/mcp",
                "npx -y @modelcontextprotocol/server-github",
                "curl -H 'Authorization: Bearer YOUR_API_KEY' https://api.example.com/v1",
                "https://gateway.example.com/?token=YOUR_GATEWAY_TOKEN",
                "ollama run mistralai/Mistral-Large-4-1T-A52B",
                "docker pull ghcr.io/example/app@sha256:8da1f38838119864e593e9e591355dd53b5d407e4a7383aac68f095efdac1ad5",
            ],
        ), [])

    def test_other_fields_are_not_scanned_for_secrets(self):
        self.assertEqual(problems(tasks=["Rotate an sk-proj-abcdefghijklmnop1234 style key"]), [])


class BuildRefusesBadDataTest(unittest.TestCase):
    """Runs build.py in a scratch copy of the repository files it reads."""

    def run_build(self, mutate, outputs=("llms-full.txt",)):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            for name in ("build.py", "added_dates.py", "specs.py", "guides.py", "builds.py", "entry_fields.py",
                         "stars-queue.json", "guides.json", "builds.json"):
                shutil.copy(ROOT / name, tmp / name)
            data = json.loads((ROOT / "resources.json").read_text())
            mutate(data["resources"][0])
            (tmp / "resources.json").write_text(json.dumps(data))
            out = subprocess.run([sys.executable, "build.py"], cwd=tmp, capture_output=True, text=True)
            files = {n: (tmp / n).read_bytes() if (tmp / n).exists() else b"" for n in outputs}
            if outputs == ("llms-full.txt",):
                return out, files["llms-full.txt"].decode()
            return out, files

    def test_secret_in_auth_stops_the_build(self):
        out, _ = self.run_build(lambda e: e.update(auth="Bearer abcdefghijklmnop123456"))
        self.assertNotEqual(out.returncode, 0)
        self.assertIn("auth seems to hold a bearer token", out.stderr)

    def test_fields_on_every_entry_leave_the_short_indexes_byte_identical(self):
        names = ("README.md", "llms.txt")
        data = json.loads((ROOT / "resources.json").read_text())

        def add_all(_):
            pass
        out, plain = self.run_build(add_all, names)
        self.assertEqual(out.returncode, 0, out.stderr)
        for name in names:
            self.assertEqual(plain[name], (ROOT / name).read_bytes(), f"{name} matches the committed file")
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            for name in ("build.py", "added_dates.py", "specs.py", "guides.py", "builds.py", "entry_fields.py",
                         "stars-queue.json", "guides.json", "builds.json"):
                shutil.copy(ROOT / name, tmp / name)
            for e in data["resources"]:
                e.update({k: copy.deepcopy(GOOD[k]) for k in entry_fields.ORDER})
            (tmp / "resources.json").write_text(json.dumps(data))
            out = subprocess.run([sys.executable, "build.py"], cwd=tmp, capture_output=True, text=True)
            self.assertEqual(out.returncode, 0, out.stderr)
            for name in names:
                self.assertEqual((tmp / name).read_bytes(), (ROOT / name).read_bytes(), f"{name} leaves the fields out")
            self.assertIn("Tasks it suits:", (tmp / "llms-full.txt").read_text())

    def test_existing_entries_build_unchanged_and_llms_full_matches_main(self):
        out, files = self.run_build(lambda e: None, ("README.md", "llms.txt", "llms-full.txt"))
        self.assertEqual(out.returncode, 0, out.stderr)
        for name, body in files.items():
            self.assertEqual(body, (ROOT / name).read_bytes(), f"{name} is unchanged by the new fields")
        try:
            main = subprocess.run(["git", "show", "main:llms-full.txt"], cwd=ROOT, capture_output=True, check=True).stdout
        except (OSError, subprocess.CalledProcessError):
            self.skipTest("no git history with a main branch")
        self.assertEqual(files["llms-full.txt"], main, "llms-full.txt is byte for byte main's")

    def test_bad_field_stops_the_build_with_a_clear_message(self):
        first = json.loads((ROOT / "resources.json").read_text())["resources"][0]["id"]
        out, _ = self.run_build(lambda e: e.update(links=["http://insecure.example"]))
        self.assertNotEqual(out.returncode, 0)
        self.assertIn(f"{first}: links item 'http://insecure.example' must be one https URL", out.stderr)

    def test_good_fields_build_and_show_in_llms_full(self):
        def add(e):
            e.update({k: copy.deepcopy(GOOD[k]) for k in entry_fields.ORDER})
        out, full = self.run_build(add)
        self.assertEqual(out.returncode, 0, out.stderr)
        self.assertIn("Tasks it suits: Turn meeting audio into notes; Summarise a podcast episode\n", full)
        self.assertIn("More official links: https://example.com/pricing; https://github.com/example/fixture\n", full)


class WhereTheFieldsShowTest(unittest.TestCase):
    def test_text_lines_for_llms_full_and_markdown(self):
        self.assertEqual(entry_fields.text_lines(BASE), [])
        self.assertEqual(entry_fields.text_lines(GOOD, "- "), [
            "- Tasks it suits: Turn meeting audio into notes; Summarise a podcast episode",
            "- How to connect: https://example.com/mcp; npx fixture-cli",
            "- Cost: Free tier of 10 hours a month; paid plans from US$10 a month.",
            "- Sign-in and keys: Needs an API key from the dashboard.",
            "- More official links: https://example.com/pricing; https://github.com/example/fixture",
        ])

    def test_entry_page_section_shows_only_with_fields(self):
        self.assertEqual(build_site.render_usage(BASE), "")
        html = build_site.render_usage(dict(GOOD, auth="Key <b>here</b> & there"))
        self.assertIn('<h2 id="h-usage">Using it</h2>', html)
        self.assertIn("<li>Summarise a podcast episode</li>", html)
        self.assertIn("<li><code>npx fixture-cli</code></li>", html)
        self.assertIn('<a href="https://example.com/pricing">example.com/pricing</a>', html)
        self.assertIn("Key &lt;b&gt;here&lt;/b&gt; &amp; there", html)

    def test_real_entries_pass(self):
        data = json.loads((ROOT / "resources.json").read_text())
        self.assertEqual(entry_fields.check(data["resources"]), [])


if __name__ == "__main__":
    unittest.main()
