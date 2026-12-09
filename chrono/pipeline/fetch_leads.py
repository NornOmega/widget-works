"""Read how each card's Wikipedia article names its subject in its first sentence.

"The '''Eiffel Tower''' is a ..." tells us to write "the Eiffel Tower"; "The '''euro''' is ..."
gives both the article and the casing ("the euro"); "'''Apple Inc.''' is ..." takes no article.
The first sentence is also kept ("sentence"): when Wikidata's description is missing or says
too little ("military conflict"), the card's context line comes from it instead.

Output: data/raw/leads.json  {title: {"the": bool, "bold": str, "sentence": str} | null}
"""
import gzip
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from pipeline.http import get_text

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "raw" / "leads.json"


def strip_blocks(text: str, open_: str, close: str) -> str:
    out, depth, i = [], 0, 0
    while i < len(text):
        if text.startswith(open_, i):
            depth += 1
            i += len(open_)
        elif depth and text.startswith(close, i):
            depth -= 1
            i += len(close)
        else:
            if not depth:
                out.append(text[i])
            i += 1
    return "".join(out)


def first_sentence(line: str) -> str:
    """Plain text of the lead's first sentence."""
    t = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", line)
    t = re.sub(r"\[https?://\S+\s*([^\]]*)\]", r"\1", t)
    t = re.sub(r"'{2,}", "", t)
    t = re.sub(r"<[^>]+>", "", t)
    t = strip_blocks(t, "(", ")")                     # "(born 1945)", pronunciations
    t = re.sub(r"&nbsp;", " ", t)
    t = re.sub(r"\s+", " ", t).strip()
    # The first full stop that ends a sentence, not "Jr." or "U.S." or "St.".
    m = re.search(r"(?<!\b[A-Z])(?<!\bJr)(?<!\bSr)(?<!\bSt)(?<!\bDr)(?<!\bMr)(?<!\bvs)(?<!\bc)\.(?=\s+[A-Z\"]|$)", t)
    return t[: m.start()] if m else t


def lead(wikitext: str) -> dict | None:
    t = re.sub(r"<!--.*?-->", "", wikitext, flags=re.S)
    t = re.sub(r"<ref[^>/]*/>", "", t)
    t = re.sub(r"<ref[^>]*>.*?</ref>", "", t, flags=re.S)
    t = strip_blocks(t, "{{", "}}")
    t = strip_blocks(t, "{|", "|}")
    for line in t.splitlines():
        s = line.strip()
        if not s or s[0] in "[|!*#:=;{}<" and not s.startswith("'''"):
            if not s.startswith("[[") or s.startswith(("[[File:", "[[Image:", "[[Category:")):
                continue
        m = re.search(r"'''(.+?)'''", s)
        if not m:
            continue
        before = s[: m.start()]
        bold = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", m.group(1)).replace("''", "").strip()
        # "The '''Eiffel Tower'''", or "The modern '''Olympic Games'''".
        the = bool(re.search(r"\bthe\s*$", before, re.I) or re.fullmatch(r"\s*The(\s+[\w-]+){1,3}\s*", before))
        return {"the": the, "bold": bold, "before": before[-40:], "sentence": first_sentence(s)}
    return None


def infobox_names(wikitext: str, field: str, n: int = 2) -> list[str]:
    """The first names in an infobox field, in the article's order: "| starring = {{Plainlist|
    * [[Robert Downey Jr.]] * [[Chris Evans]] ..." gives billing order, unlike Wikidata."""
    m = re.search(rf"\n\s*\|\s*{field}\s*=(.*?)(?=\n\s*\|\s*[\w ]+=|\n\}}\}})", wikitext, re.S | re.I)
    if not m:
        return []
    body = re.sub(r"<!--.*?-->|<ref[^>]*/>|<ref[^>]*>.*?</ref>", "", m.group(1), flags=re.S)
    names = [re.sub(r"\s*\(.*?\)", "", x).strip() for x in re.findall(r"\[\[(?:[^|\]]*\|)?([^\]]+)\]\]", body)]
    if not names:
        body = re.sub(r"\{\{(?:plain ?list|unbulleted list|ubl|flatlist)\s*\|?", "", body, flags=re.I)
        names = [x.strip(" *|{}'") for x in re.split(r"<br\s*/?>|\n|\|", body)]
    return [x for x in names if x and len(x) < 60 and not x.startswith(("File:", "Category:"))][:n]


def fetch(title: str):
    try:
        text = get_text("https://en.wikipedia.org/w/index.php", {"title": title, "action": "raw"})
        info = lead(text)
        if info is not None:
            info["starring"] = infobox_names(text, "starring")
            info["developer"] = infobox_names(text, "developer", 1)
        return title, info
    except Exception as e:  # missing page or network: the build falls back to rules
        print(f"  {title}: {e}", file=sys.stderr)
        return title, None


def main() -> None:
    titles = set()
    with gzip.open(ROOT / "data" / "events.jsonl.gz", "rt", encoding="utf-8") as f:
        for line in f:
            ev = json.loads(line)
            if ev["tier"] and ev.get("enwiki"):
                titles.add(ev["enwiki"])
    done = json.loads(OUT.read_text()) if OUT.exists() else {}
    done = {k: v for k, v in done.items() if v is None or "starring" in v}  # re-read older entries
    todo = sorted(titles - set(done))
    print(f"{len(titles)} titles, {len(todo)} to fetch", file=sys.stderr)
    with ThreadPoolExecutor(4) as pool:
        for i, (title, info) in enumerate(pool.map(fetch, todo), 1):
            done[title] = info
            if i % 500 == 0:
                OUT.write_text(json.dumps(done, ensure_ascii=False, sort_keys=True))
                print(f"  {i}/{len(todo)}", file=sys.stderr)
    OUT.write_text(json.dumps(done, ensure_ascii=False, sort_keys=True))
    print(f"wrote {OUT.relative_to(ROOT)}: {sum(v is not None for v in done.values())} leads found", file=sys.stderr)


if __name__ == "__main__":
    main()
