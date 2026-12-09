"""Step 1: seed topics from Wikipedia's Vital Articles lists (levels 4 and 5).

Vital Articles are lists that Wikipedia editors maintain of the most important topics,
about 60,000 in all. We use them as a human-curated familiarity floor: an event can only
enter the game if its article is on one of these lists.

We read the lists as raw wikitext (served from Wikimedia's cache), crawl subpages, and
map article titles to Wikidata items through the Wikidata Query Service.
Output: data/raw/seeds.jsonl.gz, one line per item: {qid, title, level, lists}.
"""
from __future__ import annotations

import gzip
import html
import json
import re
import sys
from pathlib import Path

from .http import get_json, get_text

INDEX = "https://en.wikipedia.org/w/index.php"
SPARQL = "https://query.wikidata.org/sparql"
DATA = Path(__file__).resolve().parent.parent / "data" / "raw"

LINK = re.compile(r"\[\[([^\]\[|#{}]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]")
SUBPAGE = re.compile(r"(?:\[\[|\{\{)\s*(Wikipedia:Vital articles/Level %s/[^\]|#{}]+)")
SKIP_SUBPAGE = re.compile(r"Article alerts|Removed|[Dd]raft|Candidates|Archive|Talk")
NAMESPACED = re.compile(r"^\s*:?\s*(Wikipedia|WP|Category|File|Image|Template|Help|Portal|Talk|User|"
                        r"Special|Module|Draft|MOS|H|w|wikt|d|commons|meta|mw)\s*:", re.I)


def normalise(title: str) -> str:
    t = html.unescape(title).replace("_", " ").strip()
    t = re.sub(r"\s+", " ", t)
    return t[:1].upper() + t[1:] if t else t


def raw(title: str) -> str:
    text = get_text(INDEX, {"title": title, "action": "raw"})
    m = re.match(r"\s*#REDIRECT\s*\[\[([^\]]+)\]\]", text, re.I)
    if m:
        return get_text(INDEX, {"title": m.group(1), "action": "raw"})
    return text


def crawl(level: int) -> dict[str, set[str]]:
    """Article title -> set of list-page names it appears on."""
    root = f"Wikipedia:Vital articles/Level {level}"
    sub_re = re.compile(SUBPAGE.pattern % level)
    seen, queue, out = set(), [root], {}
    while queue:
        page = queue.pop(0)
        if page in seen:
            continue
        seen.add(page)
        text = raw(page)
        short = page.split(f"Level {level}", 1)[1].strip("/") or "(index)"
        n = 0
        for m in sub_re.finditer(text):
            sp = m.group(1).strip()
            if not SKIP_SUBPAGE.search(sp) and sp not in seen:
                queue.append(sp)
        if page != root:  # the index page links to everything else, not to articles
            for m in LINK.finditer(text):
                t = m.group(1)
                if NAMESPACED.match(t) or t.startswith("/"):
                    continue
                out.setdefault(normalise(t), set()).add(short)
                n += 1
        print(f"  L{level} {short}: {n} links", file=sys.stderr)
    return out


def titles_to_qids(titles: list[str]) -> dict[str, str]:
    out = {}
    for i in range(0, len(titles), 120):
        chunk = titles[i:i + 120]
        values = " ".join(json.dumps(t, ensure_ascii=False) + "@en" for t in chunk)
        q = ("SELECT ?name ?item WHERE { VALUES ?name { %s } "
             "?a schema:name ?name; schema:isPartOf <https://en.wikipedia.org/>; schema:about ?item }" % values)
        d = get_json(SPARQL, {"query": q, "format": "json"})
        for b in d["results"]["bindings"]:
            out[b["name"]["value"]] = b["item"]["value"].rsplit("/", 1)[1]
    return out


def main(levels=(4, 5)) -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    seeds: dict[str, dict] = {}
    for level in levels:
        pages = crawl(level)
        qids = titles_to_qids(sorted(pages))
        missing = len(pages) - len(qids)
        print(f"level {level}: {len(pages)} titles, {len(qids)} mapped to Wikidata, {missing} unmapped "
              f"(redirects or non-articles)", file=sys.stderr)
        for title, qid in qids.items():
            s = seeds.setdefault(qid, {"qid": qid, "title": title, "level": level, "lists": []})
            s["level"] = min(s["level"], level)
            for lst in sorted(pages[title]):
                tag = f"L{level}/{lst}"
                if tag not in s["lists"]:
                    s["lists"].append(tag)
    with gzip.open(DATA / "seeds.jsonl.gz", "wt", encoding="utf-8") as f:
        for qid in sorted(seeds, key=lambda q: int(q[1:])):
            f.write(json.dumps(seeds[qid], ensure_ascii=False) + "\n")
    print(f"wrote {len(seeds)} seeds", file=sys.stderr)


if __name__ == "__main__":
    main()
