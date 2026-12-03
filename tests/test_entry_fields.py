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
            ({"connect": [3]}, "connect item 1 must be text, not int"),
            ({"links": None}, "links must be a non-empty list"),
            ({"cost": ["Free"]}, "cost must be text"),
            ({"auth": 0}, "auth must be text"),
        ]:
            found = problems(**fields)
            self.assertTrue(any(pattern in p for p in found), (fields, found))

    def test_empty_and_untidy_text(self):
        self.assertIn("fixture: cost is empty", problems(cost="  "))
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
        self.assertIn("fixture: tasks item 2 repeats item 1", problems(tasks=["Same task", "same task"]))

    def test_links(self):
        self.assertIn("fixture: links item 1 must be one https URL with no spaces", problems(links=["http://example.com/docs"]))
        self.assertIn("fixture: links item 1 must be one https URL with no spaces", problems(links=["https://a.example b"]))
        self.assertIn("fixture: links item 1 repeats url; the canonical link stays in url only", problems(links=["https://example.com"]))
        self.assertIn("fixture: links item 2 repeats item 1", problems(links=["https://a.example/", "https://a.example"]))
        for bad, why in [
            ("https://localhost/docs", "public host name"),
            ("https://127.0.0.1/docs", "public host name"),
            ("https://[::1]/docs", "public host name"),
            ("https://intranet/docs", "public host name"),
            ("https://user@example.org/docs", "user name or password"),
            ("https://user:pass@example.org/docs", "user name or password"),
            ("https://example.org/docs?apikey=x", "credential"),
            ("https://example.org/docs?Access_Token=x", "credential"),
            ("https://example.org/docs?sig=x&page=2", "credential"),
            ("https://example.org/docs?my_secret_value=x", "credential"),
            ("https://example.org/docs#access_token=x", "credential"),
            ("https://example.org:99999/docs", "not a valid URL"),
        ]:
            found = problems(links=[bad])
            self.assertTrue(any(why in p for p in found), (bad, found))
        self.assertEqual(problems(links=["https://www.firecrawl.dev/pricing", "https://docs.example.org/a?page=2#setup"]), [])


class SecretTest(unittest.TestCase):
    def test_auth_and_connect_refuse_credential_values(self):
        for key, value in [
            ("auth", "Use sk-proj-abcdefghijklmnop1234 as the key."),
            ("auth", "Token ghp_abcdefghijklmnopqrstuvwxyz0123"),
            ("auth", "Key id AKIAIOSFODNN7EXAMPLE"),
            ("auth", "xoxb-1234567890-abcdefghij"),
            ("auth", "AIzaSyA1234567890abcdefghijklmnopqrstu"),
            ("connect", ["curl -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9abc' https://api.example.com"]),
            ("connect", ["fixture login 9f8a7c6b5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0aZZ"]),
            ("tasks", ["Rotate sk-proj-abcdefghijklmnop1234"]),
            ("cost", "Paid with key ghp_abcdefghijklmnopqrstuvwxyz0123"),
        ]:
            found = problems(**{key: value})
            self.assertTrue(any("never its value" in p and "seems to hold" in p for p in found), (value, found))
        for key, value in [
            ("connect", ["npx tool --url https://mcp.example.com/sse?api_key=abc"]),
            ("connect", ["git clone https://user:pw@git.example.com/repo"]),
            ("cost", "Pricing at https://example.com/p?token=abc"),
            ("auth", "Sign in at https://example.com/login?session=abc"),
            ("tasks", ["Read https://example.com/x?password=abc"]),
        ]:
            found = problems(**{key: value})
            self.assertTrue(any("holds a URL that" in p for p in found), (value, found))

    def test_names_placeholders_ids_and_digests_pass(self):
        self.assertEqual(problems(
            auth="Needs OPENAI_API_KEY, or GITHUB_PERSONAL_ACCESS_TOKEN with the repo scope.",
            connect=[
                "claude mcp add --transport http linear https://mcp.linear.app/mcp",
                "npx -y @modelcontextprotocol/server-github",
                "curl -H 'Authorization: Bearer YOUR_API_KEY' https://api.example.com/v1",
                "ollama run mistralai/Mistral-Large-4-1T-A52B",
                "docker pull ghcr.io/example/app@sha256:8da1f38838119864e593e9e591355dd53b5d407e4a7383aac68f095efdac1ad5",
            ],
        ), [])

    def test_env_var_names_pass_in_every_field(self):
        self.assertEqual(problems(auth="Needs FIRECRAWL_API_KEY.", cost="See https://www.firecrawl.dev/pricing",
                                  tasks=["Set FIRECRAWL_API_KEY then scrape a site"]), [])

    def test_diagnostics_never_repeat_the_value(self):
        marker = "NONSECRET_FIXTURE_VALUE"
        found = problems(
            tasks=[f" {marker} ", marker * 20, 7],
            connect=[f"  npx tool https://mcp.example.com/sse?token={marker}", f"{marker}\n"],
            cost=f"{marker} \u2014 " + "x" * 700,
            auth=f" Bearer {marker}xyz ",
            links=[f"https://example.org/p?api_key={marker}", f"https://{marker}:{marker}@example.org/",
                   f"http://{marker}.example", f"https://{marker}"],
        )
        self.assertGreater(len(found), 10)
        for p in found:
            self.assertNotIn(marker, p)
            self.assertNotIn(marker.lower(), p.lower())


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
        self.assertIn(f"{first}: links item 1 must be one https URL with no spaces", out.stderr)

    def test_good_fields_build_and_show_in_llms_full(self):
        def add(e):
            e.update({k: copy.deepcopy(GOOD[k]) for k in entry_fields.ORDER})
        out, full = self.run_build(add)
        self.assertEqual(out.returncode, 0, out.stderr)
        self.assertIn("Tasks it suits: Turn meeting audio into notes; Summarise a podcast episode\n", full)
        self.assertIn("More official links: https://example.com/pricing; https://github.com/example/fixture\n", full)


MARKER = "NONSECRET_FIXTURE_VALUE"


def sage_fixture(e):
    e.update(
        links=[f"https://example.org/docs?api_key={MARKER}", f"https://{MARKER}:{MARKER}@example.org/"],
        connect=[f"  npx fixture-mcp --url https://mcp.example.org/sse?token={MARKER}"],
    )


class BothEntryPointsRefuseTest(unittest.TestCase):
    """build.py and site/build_site.py both refuse SAGE's fixture, say why without the value, and
    write nothing that holds it."""

    def files_holding(self, folder, skip):
        return [p for p in Path(folder).rglob("*") if p.is_file() and p not in skip and MARKER.encode() in p.read_bytes()]

    def test_build_py(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            for name in ("build.py", "added_dates.py", "specs.py", "guides.py", "builds.py", "entry_fields.py",
                         "stars-queue.json", "guides.json", "builds.json"):
                shutil.copy(ROOT / name, tmp / name)
            data = json.loads((ROOT / "resources.json").read_text())
            sage_fixture(data["resources"][0])
            (tmp / "resources.json").write_text(json.dumps(data))
            out = subprocess.run([sys.executable, "build.py"], cwd=tmp, capture_output=True, text=True)
            self.assertNotEqual(out.returncode, 0)
            first = data["resources"][0]["id"]
            for why in ("links item 1 has a query parameter", "links item 2 has a user name or password",
                        "connect item 1 has spaces at an end", "connect item 1 holds a URL that has a query parameter"):
                self.assertIn(f"{first}: {why}", out.stderr)
            self.assertNotIn(MARKER, out.stderr + out.stdout)
            self.assertEqual(self.files_holding(tmp, {tmp / "resources.json"}), [])
            for name in ("README.md", "llms.txt", "llms-full.txt"):
                self.assertFalse((tmp / name).exists(), f"{name} was not written")

    def test_build_site_py(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            data = json.loads((ROOT / "resources.json").read_text())
            sage_fixture(data["resources"][0])
            (tmp / "resources.json").write_text(json.dumps(data))
            saved = build_site.ROOT, build_site.DIST
            build_site.ROOT, build_site.DIST = tmp, tmp / "dist"
            try:
                with self.assertRaises(SystemExit) as stop:
                    build_site.main()
            finally:
                build_site.ROOT, build_site.DIST = saved
            message = str(stop.exception.code)
            # build_site.py names the first problem and counts the rest.
            self.assertRegex(message, rf"{data['resources'][0]['id']}: connect item 1 has spaces at an end \(\d+ more like this\.\)")
            self.assertNotIn(MARKER, message)
            self.assertFalse((tmp / "dist").exists(), "no site was written")
            self.assertEqual(self.files_holding(tmp, {tmp / "resources.json"}), [])


BYPASSES = [
    ("connect", f"api.example.com/v1?api_key={MARKER}"),
    ("links", f"https://h.example.com/x?a=1;token={MARKER}"),
    ("links", f"https://h.example.com/x#access_token={MARKER}"),
    ("connect", f'"https://h.example.com/x?a=1"&token={MARKER}'),
    ("links", f"https://h.example.com/x?api%5Fkey={MARKER}"),
    ("connect", f"?%74oken={MARKER}"),
    ("connect", f"api%255Fkey={MARKER}"),
    ("links", f"https://h.example.com/x?page=2&%2561ccess%255Ftoken={MARKER}"),
]


class ParserBypassTest(unittest.TestCase):
    """Credential pairs without a scheme, after a semicolon, in a fragment, or after a quote are
    refused by entry_fields, build.py and site/build_site.py, without repeating the value."""

    def test_check_refuses_each_without_echo(self):
        for key, item in BYPASSES:
            found = problems(**{key: [item]})
            self.assertTrue(found, item)
            self.assertTrue(any("looks like a credential" in p for p in found), (item, found))
            for p in found:
                self.assertNotIn(MARKER, p)
        found = problems(tasks=["curl host/x?token=abcdef"], cost="?session=abc")
        self.assertIn("fixture: tasks item 1 holds a name=value pair whose name looks like a credential; leave it out", found)
        self.assertIn("fixture: cost holds a name=value pair whose name looks like a credential; leave it out", found)

    def test_both_entry_points_refuse_each(self):
        for key, item in BYPASSES:
            data = json.loads((ROOT / "resources.json").read_text())
            first = data["resources"][0]
            first[key] = [item]
            with tempfile.TemporaryDirectory() as tmp:
                tmp = Path(tmp)
                for name in ("build.py", "added_dates.py", "specs.py", "guides.py", "builds.py", "entry_fields.py",
                             "stars-queue.json", "guides.json", "builds.json"):
                    shutil.copy(ROOT / name, tmp / name)
                (tmp / "resources.json").write_text(json.dumps(data))
                out = subprocess.run([sys.executable, "build.py"], cwd=tmp, capture_output=True, text=True)
                self.assertNotEqual(out.returncode, 0, item)
                self.assertIn(f"{first['id']}: {key} item 1", out.stderr)
                self.assertNotIn(MARKER, out.stderr + out.stdout)
                self.assertFalse((tmp / "llms-full.txt").exists())
                saved = build_site.ROOT, build_site.DIST
                build_site.ROOT, build_site.DIST = tmp, tmp / "dist"
                try:
                    with self.assertRaises(SystemExit) as stop:
                        build_site.main()
                finally:
                    build_site.ROOT, build_site.DIST = saved
                self.assertIn(f"{first['id']}: {key} item 1", str(stop.exception.code))
                self.assertNotIn(MARKER, str(stop.exception.code))
                self.assertFalse((tmp / "dist").exists())

    def test_public_text_still_passes(self):
        self.assertEqual(problems(
            links=["https://www.firecrawl.dev/pricing"],
            auth="Needs FIRECRAWL_API_KEY.",
            connect=["Hosted MCP (API key as Bearer token): https://mcp.firecrawl.dev/v2/mcp"],
        ), [])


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
