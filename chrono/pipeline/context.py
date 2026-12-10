"""The line under a card's name that says who or what it is, and where: "President of the
United States", "Series of wars between England and France", "Plane crash in the Netherlands".

It comes from the Wikidata description, which often carries the date ("president of the United
States from 1961 to 1963", "1917–1922 political change in Russia", "super typhoon in 2013").
A date there would give the answer away, so the date is cut out and the rest kept. Only if
something still points at the date is the line dropped.
"""
import re

ERA = r"(?:\s*(?:BCE?|AD|CE))?"
YEAR = rf"(?:c\.\s*|ca\.\s*|circa\s+)?\d{{1,4}}s?{ERA}"
SPAN = rf"{YEAR}(?:\s*(?:–|-|—|to|until|and)\s*(?:{YEAR}|present|today))?"
CENTURY = r"(?:(?:early|mid|late|the early|the mid|the late)[- ])?\d{1,2}(?:st|nd|rd|th)(?:[- ]|\s+(?:and|to)\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)[- ])century" + ERA
MILLENNIUM = r"\d(?:st|nd|rd|th)[- ]millennium" + ERA

MONTHS = r"(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?"
# Full dates become bare years first, so the cuts below see "1886", not "Tuesday, May 4, 1886".
NORMALIZE = [
    # Ranges become their last day first: "27 May and 4 June 1940", "14–15 April 1912", "May-June 1921".
    (rf"\b\d{{1,2}}(?:st|nd|rd|th)?\s+{MONTHS}\s+(?:and|to|until|–|-)\s+(\d{{1,2}}(?:st|nd|rd|th)?\s+{MONTHS}\s+\d{{3,4}})", r"\1"),
    (rf"\b\d{{1,2}}\s*(?:–|-|to|and)\s*(\d{{1,2}}\s+{MONTHS}\s+\d{{3,4}})", r"\1"),
    (rf"\b{MONTHS}\s*(?:–|-|to|and)\s*({MONTHS}\s+\d{{3,4}})", r"\1"),
    (r"\s+at\s+\d{1,2}[:.]\d{2}\s*(?:a\.m\.?|p\.m\.?|am|pm)?", ""),               # "at 5:29 a.m."
    (rf"(?:\b[A-Z][a-z]+day,?\s+)?(?:\d{{1,2}}(?:st|nd|rd|th)?(?:\s*(?:and|–|-)\s*\d{{1,2}})?\s+)?\b{MONTHS}"
     rf"(?:\s+\d{{1,2}}(?:st|nd|rd|th)?,?)?\s+(\d{{1,4}})\b", r"\1"),
    (r"(?i)\b(?:early|mid|late)[- ](\d{3,4}s?)\b", r"\1"),
    (r"\b(\d{3,4})/\d{2,4}\b", r"\1"),                                       # "1869/1870 novel"
]

CUTS = [
    rf",?\s*\bon the (?:night|morning|evening|afternoon|eve) of\s+(?:{SPAN})\b",
    rf"\s+(?:starting|beginning|culminating|ending|lasting)(?:\s+(?:in|on|from))?\s+(?:{SPAN})(?=\W|$)",
    r"\s*\([^()]*\d[^()]*\)",                                                   # "(1917–1963)"
    rf",?\s*\b(?:from|between)\s+(?:the\s+)?(?:{CENTURY}|{SPAN})(?:\s*(?:to|until|and)\s*(?:the\s+)?(?:{CENTURY}|{SPAN}))?",
    rf",?\s*\b(?:in|of|since|until|during|around|about|by|on|after|before|c\.|circa)\s+(?:the\s+)?(?:{CENTURY}|{MILLENNIUM})",
    rf",?\s*\b(?:in|since|until|during|around|about|by|on|after|before|of)\s+(?:the\s+)?(?:early\s+|mid-|mid\s+|late\s+)?(?:\d{{1,2}}\s+\w+\s+)?{SPAN}\b",
    rf"^(?:{CENTURY}|{MILLENNIUM})\s*",                                         # "14th-century emperor"
    rf"\b(?:{CENTURY}|{MILLENNIUM})\s*",
    rf"^(?:\d+[- ]years?\s+)?(?:{SPAN})\s+",                                    # "1991–2001 series of wars"
    rf",?\s*\b{SPAN}$",                                                         # "..., 1187"
    r"\b\d+[- ](?:year|day|month|week)s?[- ](?:long\s+)?",                     # "13 year", "100-day"
    r"\s*\band again in\s+\d{3,4}",
    r"\s*\b\d{3,4}\s*[–-]\s*\d{2,4}\b",                                       # "Emperor 1804–1814"
    r"\b(?:ongoing|current|present-day|recent)\s+",
    r"\s+and again\b",
    r"\s+era\b",
    r"\s+(?:(?:that|which)\s+)?(?:fought|took place|occurred|happened)(?=\s*(?:,|$|in\b|at\b|near\b|on\b))",
    r"\s+(?:fought|held|founded|built|established|occurring|occurred|that took place|which took place)\s*$",
]


def clean(description: str | None) -> str:
    text = description or ""
    for pattern, repl in NORMALIZE:
        text = re.sub(pattern, repl, text)
    for pattern in CUTS:
        text = re.sub(pattern, " ", text, flags=re.I)
    text = re.sub(r"\s+", " ", text)
    text = re.sub(r"\s+([,;.])", r"\1", text)
    text = re.sub(r"([,;])(?:\s*[,;])+", r"\1", text)
    text = re.sub(r",\s+(in|at|near|on)\b", r" \1", text)
    text = re.sub(r"\b(?:from|in|of|since|until|during|between|and|the|a|an|on|by)$", "", text.strip(" ,;:–-"), flags=re.I)
    text = text.strip(" ,;:–-")
    # Wikidata drops the last full stop even from abbreviations: "Washington, D.C", "Coolio ft. L.V".
    if re.search(r"(?:\b[A-Za-z]\.)+[A-Za-z]$", text):
        text += "."
    return text


def shorten(text: str, limit: int = 90) -> str | None:
    """Keep it to one line: cut at a clause boundary, never mid-word."""
    if len(text) <= limit:
        return text
    for sep in (";", ",", " that ", " in which ", " which ", " who ", " where ", " when ", " during ", " in which ",
                " leading to ", " resulting in ", " between ", " from ", " and "):
        head = text[:limit].rsplit(sep, 1)[0]
        if sep in text[:limit] and len(head) >= 12:
            return re.sub(r"\s+(?:in|of|on|at|by|to|the|a|an|and|from|with)$", "", head.rstrip(" ,;"))
    return None


def says_little(text: str | None) -> bool:
    """"military conflict", "team sport": no name of a person, place or thing in it. Wikidata
    descriptions start lower-case, so any capital marks a name ("American actor", "war in Cuba")."""
    if not text or len(text.split()) < 2:
        return True
    return not re.search(r"\b[A-Z0-9]", text)


COPULA = re.compile(r"^.*?\b(?:is|was|are|were|refers to)\s+(?:(?:an?|the|one of the)\s+)?", re.S)


def from_sentence(sentence: str | None) -> str | None:
    """"The Battle of Sekigahara was an important battle in Japan ..." -> "important battle in Japan ..."."""
    if not sentence:
        return None
    m = COPULA.match(sentence)
    if not m or m.end() > 160:
        return None
    rest = sentence[m.end():]
    rest = re.sub(r"\bin what is now\b", "in present-day", rest)
    return clean(rest) or None


def _finish(text: str | None, leaks, limit: int) -> str | None:
    text = shorten(text, limit) if text else None
    if not text or len(text.split()) < 2 or leaks(text):
        return None
    return text[0].upper() + text[1:]


def context_line(description: str | None, leaks, sentence: str | None = None) -> str | None:
    """Who or what it is, and where, with no date; None if nothing safe is left.

    The Wikidata description first. If it is missing or says too little ("military conflict"),
    the Wikipedia article's first sentence ("military conflict fought between the Russian Empire
    and an alliance of France, Britain, the Ottoman Empire and Sardinia").
    leaks(text) says whether text still gives the date away.
    """
    short = clean(description)
    line = _finish(short, leaks, 90)
    if line and not says_little(short):
        return line
    return _finish(from_sentence(sentence), leaks, 110) or line


def with_credits(line: str | None, kind: str, credits: dict | None, leaks, limit: int = 100) -> str | None:
    """Add who is in it or who made it: "Film directed by Gavin O'Connor, starring Ben Affleck and
    Jeffrey Tambor"; "Action role-playing video game by Warhorse Studios"."""
    if not credits:
        return line
    cast = [n for n in credits.get("cast", []) if n and not leaks(n)]
    dev = [n for n in credits.get("developer", []) if n and not leaks(n)]
    if kind in ("film", "tv") and cast and "starring" not in (line or ""):
        base = line or ("Film" if kind == "film" else "Television series")
        joint = ", starring " if line else " starring "
        for names in (cast[:2], cast[:1]):
            text = base + joint + " and ".join(names)
            if len(text) <= limit:
                return text
        return line
    if kind == "game" and dev and line and dev[0] not in line and " by " not in line:
        text = f"{line} by {dev[0]}"
        return text if len(text) <= limit else line
    return line
