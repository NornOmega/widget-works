"""Step 2b: English Wikipedia readership for every dated item: the familiarity signal.

Familiarity means "would a typical English-speaking player have heard of this?", which
is best measured by how many people read the English article. Source: Wikimedia's
public monthly pageview dump (pageview_complete, user agents only, all access types).
One streamed download replaces tens of thousands of rate-limited API calls; nothing
large is written to disk.

We sum desktop, mobile web and app views per day, then take the median day of the
month, which ignores one-off news spikes (a death, an anniversary).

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
MONTH = "2025-11"
URL = ("https://dumps.wikimedia.org/other/pageview_complete/monthly/"
       f"{MONTH[:4]}/{MONTH}/pageviews-{MONTH.replace('-', '')}-user.bz2")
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


def main() -> None:
    want = wanted_titles()
    days_in_month = 30 if MONTH.endswith(("-04", "-06", "-09", "-11")) else 31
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
    for t in want:
        out.setdefault(t.replace("_", " "), 0)
    (RAW / "pageviews.json").write_text(json.dumps(out, ensure_ascii=False, sort_keys=True, indent=0))
    print(f"{len(daily):,} of {len(want):,} titles had views in {MONTH} ({lines:,} English lines read)",
          file=sys.stderr)


if __name__ == "__main__":
    main()
