"""Step 2b: English Wikipedia readership for every dated item: the familiarity signal.

Familiarity means "would a typical English-speaking player have heard of this?", which
is best measured by how many people read the English article. Source: Wikimedia's
public monthly pageview dump (pageview_complete, user agents only, all access types).
One streamed download replaces tens of thousands of rate-limited API calls; nothing
large is written to disk.

We sum desktop, mobile web and app views per day, then take the median day of the
month, which ignores one-off news spikes (a death, an anniversary).

Two months a year apart, combined by their geometric mean: a film in cinemas, an album just
out or a trending app is read heavily for a few months and then fades, so the mean pulls it
well down, while lasting fame (Oppenheimer, the Titanic) is high in both and keeps its level.
(The lower of the two was tried: it also knocked steady names just above a floor below it.) One month alone let that month's new releases
pass as household names. An article read in only one month (renamed, or new) counts at a
third of that month. Wikipedia as a whole is read less each year (about a fifth less from
November 2025 to November 2026), so each later month is first scaled up by the median change
across all well-read articles: only a title that faded faster than Wikipedia itself loses out.

Line format: wiki title page_id access monthly_total day_counts
  e.g. "en.wikipedia Cleopatra 5933 desktop 81234 A2701B2650..." where the letter is
  the day (A = 1st, B = 2nd, ...) and the number that day's views.
Output: data/raw/pageviews.json {enwiki title: median daily views}.
"""
from __future__ import annotations

import gzip
import json
import re
import shutil
import statistics
import subprocess
import sys
from pathlib import Path

from .http import USER_AGENT

RAW = Path(__file__).resolve().parent.parent / "data" / "raw"
MONTHS = ["2025-11", "2026-11"]


def url(month: str) -> str:
    return ("https://dumps.wikimedia.org/other/pageview_complete/monthly/"
            f"{month[:4]}/{month}/pageviews-{month.replace('-', '')}-user.bz2")
DAY = re.compile(r"([A-Z\[\\\]^_`])(\d+)")


def wanted_titles() -> set[str]:
    titles = set()
    with gzip.open(RAW / "entities.jsonl.gz", "rt", encoding="utf-8") as f:
        for line in f:
            e = json.loads(line)
            if e.get("enwiki"):
                titles.add(e["enwiki"].replace(" ", "_"))
    # Seed titles too, so readership can be fetched while the entities are still downloading.
    for name in ("seeds.jsonl.gz", "event_seeds.jsonl.gz"):
        if (RAW / name).exists():
            with gzip.open(RAW / name, "rt", encoding="utf-8") as f:
                for line in f:
                    t = json.loads(line).get("title")
                    if t:
                        titles.add(t.replace(" ", "_"))
    return titles


def month_file(month: str) -> Path:
    return RAW / f"pageviews-{month}.json"


def fetch_month(month: str, want: set[str]) -> None:
    """Median daily readers for every wanted title in one month, cached per month."""
    URL = url(month)
    days_in_month = 30 if month.endswith(("-04", "-06", "-09", "-11")) else 31
    daily: dict[str, list[int]] = {}
    decomp = "lbzip2" if shutil.which("lbzip2") else "bzip2"
    cmd = f"curl -sfL -A '{USER_AGENT}' '{URL}' | {decomp} -dc"
    print(f"streaming {URL}", file=sys.stderr)
    proc = subprocess.Popen(cmd, shell=True, stdout=subprocess.PIPE, text=True, encoding="utf-8",
                            errors="replace", bufsize=1 << 20)
    seen_en, lines = False, 0
    for line in proc.stdout:
        if not line.startswith("en.wikipedia "):
            if seen_en:
                break  # the dump is sorted by wiki; the English block is over
            continue
        seen_en = True
        lines += 1
        parts = line.rstrip("\n").split(" ")
        if len(parts) < 6 or parts[1] not in want:
            continue
        counts = daily.setdefault(parts[1], [0] * days_in_month)
        for letter, n in DAY.findall(parts[5]):
            d = ord(letter) - ord("A")
            if d < days_in_month:
                counts[d] += int(n)
        if lines % 10_000_000 == 0:
            print(f"  {lines:,} English lines, {len(daily):,} of our titles found", file=sys.stderr)
    proc.kill()
    if not seen_en:
        raise RuntimeError("no English Wikipedia lines read: download or decompression failed")
    out = {t.replace("_", " "): int(statistics.median(c)) for t, c in daily.items()}
    month_file(month).write_text(json.dumps(out, ensure_ascii=False, sort_keys=True, indent=0))
    print(f"{len(daily):,} of {len(want):,} titles had views in {month} ({lines:,} English lines read)",
          file=sys.stderr)


def combine(counts: list[int]) -> int:
    seen = [c for c in counts if c > 0]
    if not seen:
        return 0
    if len(seen) < len(counts):
        return max(seen) // 3
    product = 1.0
    for c in seen:
        product *= c
    return round(product ** (1 / len(seen)))


def main() -> None:
    want = wanted_titles()
    months = {}
    for month in MONTHS:
        if "--refetch" in sys.argv or not month_file(month).exists():
            fetch_month(month, want)
        months[month] = json.loads(month_file(month).read_text())
    base = months[MONTHS[0]]
    scale = {}
    for m in MONTHS:
        ratios = sorted(base[t] / v for t, v in months[m].items() if v > 0 and base.get(t, 0) >= 300)
        scale[m] = ratios[len(ratios) // 2] if ratios else 1.0
    print("scale to " + MONTHS[0] + ": " + ", ".join(f"{m} x{scale[m]:.3f}" for m in MONTHS), file=sys.stderr)
    out = {}
    for t in want:
        t = t.replace("_", " ")
        out[t] = combine([round(months[m].get(t, 0) * scale[m]) for m in MONTHS])
    (RAW / "pageviews.json").write_text(json.dumps(out, ensure_ascii=False, sort_keys=True, indent=0))
    print(f"wrote pageviews.json for {len(out):,} titles: geometric mean of {', '.join(MONTHS)}", file=sys.stderr)


if __name__ == "__main__":
    main()
