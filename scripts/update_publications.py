#!/usr/bin/env python3
"""Refresh _data/publications.json from HAL, the French open archive, without the software."""

from __future__ import annotations

import json
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

HAL_ID: str = "aabadie"
API: str = "https://api.archives-ouvertes.fr/search/"
OUTPUT: Path = Path(__file__).resolve().parent.parent / "_data" / "publications.json"
FIELDS: tuple[str, ...] = (
    "halId_s", "title_s", "authFullName_s", "producedDateY_i", "docType_s",
    "journalTitle_s", "conferenceTitle_s", "doiId_s", "files_s", "language_s",
)
KINDS: dict[str, str] = {"ART": "journal", "COMM": "conference"}


def fetch() -> list[dict[str, Any]]:
    query: str = urllib.parse.urlencode({
        "q": f"authIdHal_s:{HAL_ID}",
        "fq": "-docType_s:SOFTWARE",
        "rows": 500,
        "sort": "producedDate_tdate desc",
        "fl": ",".join(FIELDS),
        "wt": "json",
    })
    with urllib.request.urlopen(f"{API}?{query}", timeout=30) as response:
        return json.load(response)["response"]["docs"]


def convert(doc: dict[str, Any]) -> dict[str, Any]:
    venue: str = doc.get("journalTitle_s") or doc.get("conferenceTitle_s") or ""
    return {
        "id": doc["halId_s"],
        "title": doc["title_s"][0].rstrip(". "),
        "authors": doc["authFullName_s"],
        "year": doc["producedDateY_i"],
        "kind": KINDS.get(doc["docType_s"], "other"),
        "venue": venue,
        "lang": doc.get("language_s", ["en"])[0],
        "url": f"https://hal.science/{doc['halId_s']}",
        "doi": doc.get("doiId_s"),
        "pdf": (doc.get("files_s") or [None])[0],
    }


def main() -> None:
    publications: list[dict[str, Any]] = [convert(doc) for doc in fetch()]
    if not publications:
        raise SystemExit("HAL returned no publication, keeping the current file")
    OUTPUT.write_text(json.dumps(publications, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{len(publications)} publications written to {OUTPUT}")


if __name__ == "__main__":
    main()
