"""Standards pages (standards/*.md) render safely and keep Gearlist's wording rules."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "site"))
import build_site  # noqa: E402


class StandardsTest(unittest.TestCase):
    def test_every_listed_standard_has_a_source_file_without_dashes(self):
        for sid, title, description, updated in build_site.STANDARDS:
            text = (ROOT / "standards" / f"{sid}.md").read_text(encoding="utf-8")
            self.assertTrue(text.startswith("# "), sid)
            for mark in ("—", "–"):
                self.assertNotIn(mark, text + title + description, sid)

    def test_markdown_is_escaped(self):
        html = build_site.md_blocks_html(["<script>x</script> and **bold**"])
        self.assertNotIn("<script>", html)
        self.assertIn("<strong>bold</strong>", html)

    def test_only_https_links_become_anchors(self):
        html = build_site.md_blocks_html(
            ["[ok](https://example.com/a?b=1) [plain](http://example.com) [bad](javascript:alert(1))"])
        self.assertIn('<a href="https://example.com/a?b=1">ok</a>', html)
        self.assertEqual(html.count("<a "), 1)
        self.assertIn("[plain](http://example.com)", html)

    def test_link_destination_cannot_break_the_attribute(self):
        html = build_site.md_blocks_html(['[x](https://example.com/"onmouseover=alert(1))'])
        self.assertNotIn('"onmouseover', html.replace("&quot;", ""))
        self.assertNotIn("<a ", html)

    def test_a_level_one_heading_in_the_body_stops_the_build(self):
        with self.assertRaises(SystemExit):
            build_site.md_blocks_html(["Some text", "# Another title", "More"])

    def test_a_table_without_rows_stops_the_build(self):
        with self.assertRaises(SystemExit):
            build_site.md_blocks_html(["|---|---|"])
        with self.assertRaises(SystemExit):
            build_site.md_blocks_html(["| A | B |"])

    def test_markers_with_trailing_whitespace_finish(self):
        import threading
        cases = [["- "], ["## "], ["1. "], ["| "], ["text", "-   ", "more"], ["#   "]]
        for case in cases:
            result = {}

            def run():
                try:
                    result["html"] = build_site.md_blocks_html(case)
                except SystemExit as exc:
                    result["exit"] = exc

            worker = threading.Thread(target=run, daemon=True)
            worker.start()
            worker.join(2)
            self.assertFalse(worker.is_alive(), f"renderer did not finish on {case!r}")

    def test_every_line_is_consumed(self):
        html = build_site.md_blocks_html(["####### seven", "> quote", "#nospace", "plain"])
        self.assertIn("seven", html)
        self.assertIn("plain", html)

    def test_tables_and_task_lists(self):
        html = build_site.md_blocks_html(["| A | B |", "|---|---|", "| 1 | 2 |", "", "- [ ] Check it"])
        self.assertIn('<th scope="col">A</th>', html)
        self.assertIn("<td>2</td>", html)
        self.assertIn("<li>Check it</li>", html)


if __name__ == "__main__":
    unittest.main()
