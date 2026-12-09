"""Date arithmetic for the question bank.

Everything is reduced to integer Julian Day Numbers (JDN) and half-open intervals
[lo, hi) of days. The rules here implement docs/POLICY.md; the checker in
chrono/checker re-implements the same policy with a different calendar algorithm so
that a bug in one shows up as a disagreement.

Three traps this module exists to avoid:
  1. Wikidata JSON uses historical year numbering (no year zero: -0030 is 30 BCE).
     Wikidata's SPARQL/RDF output uses astronomical numbering (0 = 1 BCE, -29 = 30 BCE).
     We only ever read the JSON, and convert once, here.
  2. Dates before 1582 are usually stored in the Julian calendar. A day-precision
     Julian date must be converted, not relabelled.
  3. Precision is part of the value: "1969" at year precision is a whole year, and
     "c. 2560 BCE" is a range of decades, not a point.
"""
from __future__ import annotations

from dataclasses import dataclass, field

JULIAN = "http://www.wikidata.org/entity/Q1985786"
GREGORIAN = "http://www.wikidata.org/entity/Q1985727"

DAYS_PER_YEAR = 365.2425
JDN_2000 = 2451545  # 1 January 2000, Gregorian
PRESENT_YEAR = 2026

# Wikidata "sourcing circumstances" (P1480) values that mean the date is hedged.
HEDGES = {
    "Q5727902": "circa",
    "Q18122778": "presumably",
    "Q56644435": "probably",
    "Q30230067": "possibly",
    "Q18912752": "disputed",
}


# --------------------------------------------------------------------------- calendars

def historical_to_astronomical(year: int) -> int:
    """Wikidata JSON year -> astronomical year. -1 (1 BCE) -> 0; 1 CE -> 1."""
    if year == 0:
        raise ValueError("historical numbering has no year zero")
    return year + 1 if year < 0 else year


def astronomical_to_label(year: int) -> str:
    """Astronomical year -> human label: 0 -> '1 BCE', -29 -> '30 BCE', 1969 -> '1969'."""
    if year <= 0:
        return f"{1 - year:,} BCE" if 1 - year >= 10000 else f"{1 - year} BCE"
    return str(year) if year < 10000 else f"{year:,}"


def jdn(year: int, month: int, day: int, calendar: str = GREGORIAN) -> int:
    """Astronomical (year, month, day) in the given calendar -> Julian Day Number.

    Richards' algorithm (Explanatory Supplement to the Astronomical Almanac, 2013,
    15.11). Python's // is floor division, so the formula holds for all years,
    including those before 4713 BCE where the textbook truncating version fails.
    """
    a = (14 - month) // 12
    y = year + 4800 - a
    m = month + 12 * a - 3
    base = day + (153 * m + 2) // 5 + 365 * y + y // 4
    if calendar == JULIAN:
        return base - 32083
    if calendar == GREGORIAN:
        return base - y // 100 + y // 400 - 32045
    raise ValueError(f"unknown calendar model {calendar}")


def jdn_to_year_float(day: float) -> float:
    """Julian Day Number -> decimal astronomical year (Gregorian mean year)."""
    return 2000.0 + (day - JDN_2000) / DAYS_PER_YEAR


def years_to_days(years: float) -> int:
    return int(round(years * DAYS_PER_YEAR))


# --------------------------------------------------------------------------- values

@dataclass(frozen=True)
class WikidataTime:
    """A Wikidata time value exactly as the JSON gives it."""
    time: str          # e.g. "-0030-08-12T00:00:00Z"
    precision: int     # 0 (billion years) .. 11 (day)
    calendar: str      # calendar model entity URI
    before: int = 0
    after: int = 0

    def parts(self) -> tuple[int, int, int]:
        """(historical year, month, day); month/day may be 0 at low precision."""
        sign = -1 if self.time[0] == "-" else 1
        ymd = self.time[1:].split("T", 1)[0]
        y, m, d = ymd.rsplit("-", 2)
        return sign * int(y), int(m), int(d)

    def astronomical_year(self) -> int:
        y, _, _ = self.parts()
        if y == 0 and self.precision < 9:
            return 0  # deep-time values sometimes use 0; irrelevant at that scale
        return historical_to_astronomical(y)


def base_interval(t: WikidataTime) -> tuple[int, int]:
    """The half-open day interval [lo, hi) the value denotes at its stated precision."""
    y = t.astronomical_year()
    _, m, d = t.parts()
    p = t.precision
    cal = t.calendar if t.calendar in (JULIAN, GREGORIAN) else GREGORIAN
    if p >= 11:
        lo = jdn(y, m, d, cal)
        lo, hi = lo, lo + 1
        unit = 1
    elif p == 10:
        lo = jdn(y, m, 1, cal)
        ny, nm = (y + 1, 1) if m == 12 else (y, m + 1)
        hi = jdn(ny, nm, 1, cal)
        unit = hi - lo
    elif p == 9:
        lo, hi = jdn(y, 1, 1, cal), jdn(y + 1, 1, 1, cal)
        unit = hi - lo
    else:
        # Decade and coarser. Wikidata's conventions for how a decade/century value is
        # anchored are inconsistent in practice, so take the value +/- one unit.
        span = 10 ** (9 - p)  # p=8 -> 10 years, 7 -> 100, ... 0 -> 1e9
        lo = jdn(y - span, 1, 1, GREGORIAN)
        hi = jdn(y + span, 1, 1, GREGORIAN)
        unit = years_to_days(span)
    return lo - t.before * unit, hi + t.after * unit


def hedge_pad_days(astro_year: int, hedged: bool) -> int:
    """Extra uncertainty, in days, applied on both sides (POLICY.md section 3).

    * Hedged values (circa, probably, disputed...): max(1 year, 2% of age).
    * Any value older than 1000 BCE: at least 1% of age, hedged or not, because
      absolute chronologies that old differ by school (e.g. Egyptian high/low).
    """
    age = max(PRESENT_YEAR - astro_year, 0)
    pad_years = 0.0
    if hedged:
        pad_years = max(1.0, 0.02 * age)
    if astro_year < -999:
        pad_years = max(pad_years, 0.01 * age)
    return years_to_days(pad_years)


# --------------------------------------------------------------------------- statements

@dataclass
class DateStatement:
    value: WikidataTime
    rank: str = "normal"                       # preferred | normal | deprecated
    earliest: WikidataTime | None = None      # P1319
    latest: WikidataTime | None = None        # P1326
    hedges: tuple[str, ...] = ()              # names from HEDGES

    def interval(self) -> tuple[int, int]:
        lo, hi = base_interval(self.value)
        if self.earliest is not None:
            lo = min(lo, base_interval(self.earliest)[0])
        if self.latest is not None:
            hi = max(hi, base_interval(self.latest)[1])
        pad = hedge_pad_days(self.value.astronomical_year(), bool(self.hedges))
        return lo - pad, hi + pad


@dataclass
class DatedEvent:
    """One datable moment: 'death of Cleopatra', 'Battle of Hastings', ..."""
    statements: list[DateStatement] = field(default_factory=list)

    def usable(self) -> list[DateStatement]:
        return [s for s in self.statements if s.rank != "deprecated"]

    def interval(self) -> tuple[int, int]:
        """Union hull of every non-deprecated statement: conflicting sources widen it."""
        ivs = [s.interval() for s in self.usable()]
        if not ivs:
            raise ValueError("no usable statements")
        return min(i[0] for i in ivs), max(i[1] for i in ivs)

    def headline(self) -> DateStatement:
        """The statement shown to players: preferred if any, else the most precise."""
        use = self.usable()
        pref = [s for s in use if s.rank == "preferred"] or use
        return max(pref, key=lambda s: s.value.precision)

    def hedges(self) -> set[str]:
        return {h for s in self.usable() for h in s.hedges}


# --------------------------------------------------------------------------- comparisons

def gap_bounds(x: tuple[int, int], y: tuple[int, int]) -> tuple[int, int]:
    """Smallest and largest possible |a - b| in days for a in x, b in y (half-open)."""
    x0, x1 = x[0], x[1] - 1
    y0, y1 = y[0], y[1] - 1
    lo = max(0, y0 - x1, x0 - y1)
    hi = max(abs(x1 - y0), abs(y1 - x0))
    return lo, hi


def midpoint(iv: tuple[int, int]) -> float:
    return (iv[0] + iv[1] - 1) / 2


def safety_days(gap_a: float, gap_b: float) -> int:
    """Extra margin demanded beyond the modelled uncertainty (POLICY.md section 4)."""
    return max(366, int(0.01 * max(gap_a, gap_b)))


def decide(a: tuple[int, int], b: tuple[int, int], c: tuple[int, int]) -> str | None:
    """'B' or 'C' if A is certainly closer to it under every reading of the dates
    plus the safety margin; None if the question is not safe to ask."""
    ab_lo, ab_hi = gap_bounds(a, b)
    ac_lo, ac_hi = gap_bounds(a, c)
    gab, gac = abs(midpoint(a) - midpoint(b)), abs(midpoint(a) - midpoint(c))
    s = safety_days(gab, gac)
    if ab_hi + s < ac_lo:
        return "B"
    if ac_hi + s < ab_lo:
        return "C"
    return None
