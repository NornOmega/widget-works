"""The checker's calendar code must agree with Python's own calendar, and with the
pipeline's (independently written) JDN code everywhere, by one fixed offset."""
import datetime as dt

from hypothesis import given, strategies as st

from checker.check_bank import fixed_gregorian, fixed_julian, prove, statement_interval
from pipeline.chronology import GREGORIAN, JULIAN, DateStatement, WikidataTime, decide, jdn

OFFSET = 1721425


@given(st.dates(min_value=dt.date(1, 1, 1), max_value=dt.date(9999, 12, 31)))
def test_rata_die_is_python_ordinal(d):
    assert fixed_gregorian(d.year, d.month, d.day) == d.toordinal()


@given(st.integers(-200000, 200000), st.integers(1, 12), st.integers(1, 28))
def test_two_implementations_agree_everywhere(y, m, d):
    assert jdn(y, m, d, GREGORIAN) - fixed_gregorian(y, m, d) == OFFSET
    assert jdn(y, m, d, JULIAN) - fixed_julian(y, m, d) == OFFSET


def _snak(time, prec, cal, quals=None, rank="normal"):
    return {"mainsnak": {"snaktype": "value", "datavalue": {"value": {
        "time": time, "precision": prec, "calendarmodel": cal, "before": 0, "after": 0}}},
        "rank": rank, "qualifiers": quals or {}}


@given(st.integers(-9000, 2025).filter(lambda y: y != 0), st.sampled_from([6, 7, 8, 9, 10, 11]),
       st.sampled_from([JULIAN, GREGORIAN]), st.booleans())
def test_statement_intervals_agree(year, prec, cal, circa):
    time = f"{'-' if year < 0 else '+'}{abs(year):04d}-06-15T00:00:00Z"
    quals = {"P1480": [{"snaktype": "value", "datavalue": {"value": {"id": "Q5727902"}}}]} if circa else {}
    chk = statement_interval(_snak(time, prec, cal, quals))
    mine = DateStatement(WikidataTime(time, prec, cal), hedges=("circa",) if circa else ()).interval()
    assert (mine[0] - chk[0], mine[1] - chk[1]) == (OFFSET, OFFSET)


ivs = st.tuples(st.integers(-10**6, 10**6), st.integers(1, 10**5)).map(lambda p: (p[0], p[0] + p[1]))


@given(ivs, ivs, ivs)
def test_two_provers_agree(a, b, c):
    assert prove(a, b, c) == decide(a, b, c)
