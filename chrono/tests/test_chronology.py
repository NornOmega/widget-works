"""Tests for the date core. Property tests cover the places where off-by-one errors live:
the BCE/CE boundary, the Julian/Gregorian switch, and interval arithmetic."""
import datetime as dt
import random

from hypothesis import given, settings, strategies as st

from pipeline.chronology import (
    GREGORIAN, JULIAN, DateStatement, DatedEvent, WikidataTime, astronomical_to_label,
    base_interval, decide, gap_bounds, historical_to_astronomical, jdn, midpoint,
)

ORDINAL_TO_JDN = 1721425  # date(1,1,1).toordinal() == 1 and that day is JDN 1721426


@given(st.dates(min_value=dt.date(1, 1, 1), max_value=dt.date(9999, 12, 31)))
def test_gregorian_matches_python_datetime(d):
    assert jdn(d.year, d.month, d.day, GREGORIAN) == d.toordinal() + ORDINAL_TO_JDN


def test_known_anchor_days():
    assert jdn(2000, 1, 1) == 2451545
    assert jdn(-4712, 1, 1, JULIAN) == 0            # JDN epoch: 1 Jan 4713 BCE Julian
    # The 1582 reform: Julian 4 Oct was followed by Gregorian 15 Oct.
    assert jdn(1582, 10, 4, JULIAN) + 1 == jdn(1582, 10, 15, GREGORIAN)
    # Cleopatra's death, 12 Aug 30 BCE (Julian), is 10 Aug -29 proleptic Gregorian,
    # which is what Wikidata's own RDF conversion reports.
    assert jdn(-29, 8, 12, JULIAN) == jdn(-29, 8, 10, GREGORIAN)


@given(st.integers(min_value=-100000, max_value=100000), st.integers(1, 12), st.integers(1, 28))
def test_calendars_are_monotone_and_contiguous(y, m, d):
    for cal in (JULIAN, GREGORIAN):
        assert jdn(y, m, d, cal) + 1 == jdn(y, m, d + 1, cal) or d == 28
        assert jdn(y + 1, 1, 1, cal) - jdn(y, 1, 1, cal) in (365, 366)


@given(st.integers(min_value=-5000, max_value=5000).filter(lambda y: y != 0))
def test_no_year_zero_round_trip(hist):
    astro = historical_to_astronomical(hist)
    assert astro != hist or hist > 0
    label = astronomical_to_label(astro)
    assert label == (f"{-hist} BCE" if hist < 0 else str(hist))


def test_bce_boundary_is_one_year_not_two():
    one_bce = WikidataTime("-0001-00-00T00:00:00Z", 9, JULIAN)
    one_ce = WikidataTime("+0001-00-00T00:00:00Z", 9, JULIAN)
    lo_a, hi_a = base_interval(one_bce)
    lo_b, _ = base_interval(one_ce)
    assert hi_a == lo_b           # 1 BCE ends exactly where 1 CE begins
    assert hi_a - lo_a == 366     # 1 BCE (astronomical 0) is a Julian leap year


@given(st.integers(-3000, 2025), st.sampled_from([9, 10, 11]), st.sampled_from([JULIAN, GREGORIAN]))
def test_precision_nests(year, prec, cal):
    if year == 0:
        return
    t_year = WikidataTime(f"{'-' if year < 0 else '+'}{abs(year):04d}-03-15T00:00:00Z", 9, cal)
    t = WikidataTime(t_year.time, prec, cal)
    y0, y1 = base_interval(t_year)
    a, b = base_interval(t)
    assert y0 <= a < b <= y1


interval = st.tuples(st.integers(-2_000_000, 2_000_000), st.integers(1, 200_000)).map(
    lambda p: (p[0], p[0] + p[1]))


@settings(max_examples=300)
@given(interval, interval, st.randoms())
def test_gap_bounds_contain_every_realisation(x, y, rnd):
    lo, hi = gap_bounds(x, y)
    for _ in range(20):
        a, b = rnd.randrange(*x), rnd.randrange(*y)
        assert lo <= abs(a - b) <= hi
    # and the bounds are attained at the corners
    corners = [abs(a - b) for a in (x[0], x[1] - 1) for b in (y[0], y[1] - 1)]
    assert hi == max(corners)


@settings(max_examples=300)
@given(interval, interval, interval, st.randoms())
def test_decide_is_never_wrong_for_any_reading(a, b, c, rnd):
    verdict = decide(a, b, c)
    if verdict is None:
        return
    for _ in range(30):
        pa, pb, pc = rnd.randrange(*a), rnd.randrange(*b), rnd.randrange(*c)
        if verdict == "B":
            assert abs(pa - pb) < abs(pa - pc)
        else:
            assert abs(pa - pc) < abs(pa - pb)


def _year(y, prec=9, cal=JULIAN, **kw):
    return WikidataTime(f"{'-' if y < 0 else '+'}{abs(y):04d}-01-01T00:00:00Z", prec, cal, **kw)


def test_the_cleopatra_question():
    cleo = DatedEvent([DateStatement(WikidataTime("-0030-08-12T00:00:00Z", 11, JULIAN))])
    pyramid = DatedEvent([DateStatement(_year(-2560), hedges=("circa",))])
    moon = DatedEvent([DateStatement(WikidataTime("+1969-07-20T00:00:00Z", 11, GREGORIAN))])
    assert decide(cleo.interval(), pyramid.interval(), moon.interval()) == "C"
    # The circa pad gives the pyramid about +/-92 years.
    lo, hi = pyramid.interval()
    assert 180 < (hi - lo) / 365.25 < 190


def test_conflicting_statements_widen_and_can_block():
    # Julius Caesar's birth: 100 BCE and a disputed 102 BCE.
    caesar = DatedEvent([DateStatement(_year(-100)), DateStatement(_year(-102), hedges=("disputed",))])
    lo, hi = caesar.interval()
    assert (hi - lo) / 365.25 > 5
    deprecated = DatedEvent([DateStatement(_year(-100)), DateStatement(_year(-500), rank="deprecated")])
    assert (deprecated.interval()[1] - deprecated.interval()[0]) < 367


def test_deep_antiquity_gets_floor_pad_even_without_circa():
    ev = DatedEvent([DateStatement(_year(-1600))])
    lo, hi = ev.interval()
    assert (hi - lo) / 365.25 > 2 * 0.01 * 3600


def test_midpoint_of_single_day():
    assert midpoint((10, 11)) == 10


def test_display_hides_the_year():
    from pipeline.build_events import display
    d = display("Titanic (1997 film)", "1997 film by James Cameron", 1997.9)
    assert d == {"title": "Titanic", "tag": "film", "subtitle": "Film by James Cameron"}
    assert display("1994 FIFA World Cup", "football tournament", 1994.5) is None
    d = display("Christopher Plummer", "Canadian actor (1929–2021)", 2021.1)
    assert d["subtitle"] == "Canadian actor"
    # The date is cut out of the description; who or what it is, and where, stay.
    d = display("Confucius", "5th-century BCE Chinese philosopher", -478)
    assert d["subtitle"] == "Chinese philosopher"
    d = display("John F. Kennedy", "president of the United States from 1961 to 1963 (1917–1963)", 1963.9)
    assert d["subtitle"] == "President of the United States"
    d = display("Battle of the Little Bighorn", "June 1876 battle of the Great Sioux War", 1876.5)
    assert d["subtitle"] == "Battle of the Great Sioux War"
    d = display("Haymarket affair", "aftermath of a bombing at a labor demonstration on Tuesday, May 4, 1886", 1886.3)
    assert d["subtitle"] == "Aftermath of a bombing at a labor demonstration"
    assert display("Ad Astra", "science fiction film by James Gray", 2019.7)["subtitle"] == "Science fiction film by James Gray"
    assert display("Battle of Hastings", "battle which occurred on 14 October 1066", 1066.8)["subtitle"] is None
    # A number far from the date is not a giveaway.
    assert display("2001: A Space Odyssey (film)", "1968 film by Stanley Kubrick", 1968.3)["title"] == "2001: A Space Odyssey"
