"""Mutation test: plant each kind of error in a copy of the real bank and require the
checker to fail. A checker that always passes proves nothing."""
import gzip
import json
import shutil
from pathlib import Path

import pytest

import checker.check_bank as cb

REAL = Path(__file__).resolve().parent.parent
pytestmark = pytest.mark.skipif(not (REAL / "data" / "bank.jsonl.gz").exists(), reason="bank not built")


def _copy(tmp_path, n=2000):
    (tmp_path / "data" / "raw").mkdir(parents=True)
    shutil.copy(REAL / "data" / "raw" / "entities.jsonl.gz", tmp_path / "data" / "raw")
    shutil.copy(REAL / "data" / "events.jsonl.gz", tmp_path / "data")
    bank = [json.loads(l) for _, l in zip(range(n), gzip.open(REAL / "data" / "bank.jsonl.gz", "rt"))]
    return bank


def _write(tmp_path, name, rows):
    with gzip.open(tmp_path / "data" / name, "wt") as f:
        for r in rows:
            f.write(json.dumps(r) + "\n")


def _run(tmp_path, monkeypatch):
    monkeypatch.setattr(cb, "ROOT", tmp_path)
    return cb.main()


def test_clean_copy_passes(tmp_path, monkeypatch):
    _write(tmp_path, "bank.jsonl.gz", _copy(tmp_path))
    assert _run(tmp_path, monkeypatch) == 0


def test_flipped_answer_fails(tmp_path, monkeypatch):
    bank = _copy(tmp_path)
    bank[17]["answer"] = "B" if bank[17]["answer"] == "C" else "C"
    _write(tmp_path, "bank.jsonl.gz", bank)
    assert _run(tmp_path, monkeypatch) == 1
    assert "checker proves" in (tmp_path / "reports" / "check_report.md").read_text()


def test_bce_off_by_one_in_pipeline_fails(tmp_path, monkeypatch):
    bank = _copy(tmp_path)
    used = {x for q in bank for x in (q["a"], q["b"], q["c"])}
    events = [json.loads(l) for l in gzip.open(tmp_path / "data" / "events.jsonl.gz", "rt")]
    for ev in events:  # shift one BCE event by a year, as a year-zero bug would
        if ev["id"] in used and ev["year"] < 0:
            ev["lo"] += 365; ev["hi"] += 365
            break
    _write(tmp_path, "events.jsonl.gz", events)
    _write(tmp_path, "bank.jsonl.gz", bank)
    assert _run(tmp_path, monkeypatch) == 1


def test_unprovable_question_fails(tmp_path, monkeypatch):
    bank = _copy(tmp_path)
    q = dict(bank[0]); q["c"] = q["b"]; q["answer"] = "B"   # A vs the same event twice
    bank.append(q)
    _write(tmp_path, "bank.jsonl.gz", bank)
    assert _run(tmp_path, monkeypatch) == 1


def test_wrong_displayed_date_fails(tmp_path, monkeypatch):
    bank = _copy(tmp_path)
    events = [json.loads(l) for l in gzip.open(tmp_path / "data" / "events.jsonl.gz", "rt")]
    target = bank[3]["a"]
    for ev in events:
        if ev["id"] == target:
            ev["date_label"] = "1066" if ev["year"] > 1500 else "1999"
    _write(tmp_path, "events.jsonl.gz", events)
    _write(tmp_path, "bank.jsonl.gz", bank)
    assert _run(tmp_path, monkeypatch) == 1
