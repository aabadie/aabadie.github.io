"""Checks on the built site. Run `bundle exec jekyll build` first."""

from __future__ import annotations

import json
import unittest
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT: Path = Path(__file__).resolve().parent.parent
SITE: Path = ROOT / "_site"
TRANSLATED: tuple[str, ...] = ("index.html", "experience/index.html", "publications/index.html", "teaching/index.html", "talks/index.html")
PAGES: tuple[str, ...] = (*TRANSLATED, *(f"fr/{name}" for name in TRANSLATED), "404.html")


class Page(HTMLParser):
    def __init__(self, path: Path) -> None:
        super().__init__()
        self.links: list[str] = []
        self.ids: set[str] = set()
        self.h1: int = 0
        self.lang: str | None = None
        self.alternates: dict[str, str] = {}
        self.switch: dict[str, str] = {}
        self.text: str = path.read_text(encoding="utf-8")
        self.feed(self.text)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values: dict[str, str | None] = dict(attrs)
        self.h1 += tag == "h1"
        if tag == "html":
            self.lang = values.get("lang")
        if values.get("hreflang"):
            found: dict[str, str] = self.alternates if tag == "link" else self.switch
            found[str(values["hreflang"])] = str(values["href"])
        if values.get("id"):
            self.ids.add(str(values["id"]))
        for name in ("href", "src"):
            if values.get(name):
                self.links.append(str(values[name]))


class SiteTest(unittest.TestCase):
    def test_internal_links_resolve(self) -> None:
        for name in PAGES:
            for link in Page(SITE / name).links:
                parts = urlsplit(link)
                if parts.scheme or parts.netloc:
                    continue
                with self.subTest(page=name, link=link):
                    target: Path = SITE / unquote(parts.path).lstrip("/") if parts.path else SITE / name
                    target = target / "index.html" if target.is_dir() else target
                    self.assertTrue(target.is_file())
                    if parts.fragment:
                        self.assertIn(parts.fragment, Page(target).ids)

    def test_one_h1_per_page(self) -> None:
        for name in PAGES:
            with self.subTest(page=name):
                self.assertEqual(Page(SITE / name).h1, 1)

    def test_every_publication_is_listed(self) -> None:
        publications = json.loads((ROOT / "_data/publications.json").read_text(encoding="utf-8"))
        links: list[str] = Page(SITE / "publications/index.html").links
        for item in publications:
            with self.subTest(publication=item["id"]):
                self.assertIn(item["url"], links)
                self.assertIn("Alexandre Abadie", item["authors"])

    def test_each_page_links_to_its_translation(self) -> None:
        for name in TRANSLATED:
            path: str = "/" + name.removesuffix("index.html")
            for lang, page_name in (("en", name), ("fr", f"fr/{name}")):
                with self.subTest(page=page_name):
                    page = Page(SITE / page_name)
                    self.assertEqual(page.lang, lang)
                    self.assertEqual(page.switch, {"en": path, "fr": f"/fr{path}"})
                    alternates = {key: urlsplit(url).path for key, url in page.alternates.items()}
                    self.assertEqual(alternates, {"en": path, "fr": f"/fr{path}", "x-default": path})

    def test_french_pages_stay_in_french(self) -> None:
        for name in TRANSLATED:
            page = Page(SITE / "fr" / name)
            for link in page.links:
                parts = urlsplit(link)
                if parts.netloc or not parts.path or parts.path.startswith(("/assets/", "/talks/py")):
                    continue
                with self.subTest(page=name, link=link):
                    self.assertTrue(parts.path.startswith("/fr/") or link == page.switch["en"])

    def test_both_languages_have_the_same_entries(self) -> None:
        for name in TRANSLATED:
            with self.subTest(page=name):
                english, french = Page(SITE / name), Page(SITE / "fr" / name)
                external = [[link for link in page.links if urlsplit(link).netloc and "aabadie.github.io" not in link] for page in (english, french)]
                self.assertEqual(external[0], external[1])
                self.assertEqual(english.text.count("<li"), french.text.count("<li"))
                self.assertEqual(english.text.count("<article"), french.text.count("<article"))

    def test_no_email_address(self) -> None:
        for name in PAGES:
            self.assertNotIn("@gmail", Page(SITE / name).text)


if __name__ == "__main__":
    unittest.main()
