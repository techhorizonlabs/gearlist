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

    def test_only_web_links_become_anchors(self):
        html = build_site.md_blocks_html(["[ok](https://example.com) [bad](javascript:alert(1))"])
        self.assertIn('<a href="https://example.com">ok</a>', html)
        self.assertNotIn("javascript:alert(1)\"", html)

    def test_tables_and_task_lists(self):
        html = build_site.md_blocks_html(["| A | B |", "|---|---|", "| 1 | 2 |", "", "- [ ] Check it"])
        self.assertIn('<th scope="col">A</th>', html)
        self.assertIn("<td>2</td>", html)
        self.assertIn("<li>Check it</li>", html)


if __name__ == "__main__":
    unittest.main()
