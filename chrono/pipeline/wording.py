"""How a card reads: a plain English sentence, "The Eiffel Tower was built".

A card has a subject ("Eiffel Tower", with or without "the") and a predicate ("was built").
The predicate depends on what the thing is, not only on which Wikidata date it came from:
a painting "was painted", a novel "was published", a band "formed", a war "began". What the
thing is comes from its Wikidata description ("Mural painting by Leonardo da Vinci"), with the
class-based domain as a fallback. If no honest sentence fits ("the Fermi paradox began"),
predicate() returns None and the card is dropped.

Whether the subject takes "the", and its casing ("the euro"), come from how the English
Wikipedia article names it in its first sentence (pipeline/fetch_leads.py), with a short
list of rules when that is unknown.
"""
import re

KINDS = [  # first match wins; tested against the lower-cased description and tag
    ("film", r"\b(film|movie|documentary)\b"),
    ("tv", r"\b(television|tv series|sitcom|anime series|web series|miniseries|soap opera|talk show)\b"),
    ("album", r"\b(album|\bep\b|extended play|soundtrack)\b"),
    ("song", r"\b(song|single|anthem|hymn|carol)\b"),
    ("music", r"\b(opera|symphony|concerto|ballet|musical|oratorio|suite|sonata|composition|requiem)\b"),
    ("game", r"\b(video game|game console|console|handheld)\b"),
    ("painting", r"\b(painting|fresco|mural|portrait|triptych)\b"),
    ("sculpture", r"\b(sculpture|statue|bust)\b"),
    ("photo", r"\b(photograph|photo|wallpaper)\b"),
    ("character", r"\b(character|mascot|superhero)\b"),
    ("treaty", r"\b(treaty|pact|accord|armistice|concordat|convention for|peace of|"
               r"protocol to|agreement between)\b"),
    ("legal", r"\b(supreme law|constitution|legal code|law code|bill of rights|charter of)\b"),
    ("inscription", r"\b(stele|stela|tablet|inscription|inscribed stone)\b"),
    ("flag", r"\b(flag|coat of arms|national emblem)\b"),
    ("periodical", r"\b(newspaper|magazine|journal|tabloid|broadsheet)\b"),
    ("written", r"\b(novel|novella|book|short story|story|poem|poetry|play|manga|comic|essay|treatise|"
                r"theses|memoir|sonnet|guide|guidebook|comedy|tragedy|epistle|gospel|manuscript|chronicle|fairy tale|epic|saga|trilogy|series of .*novels|non-fiction|scripture|text|"
                r"manifesto|declaration|letter|speech|address|constitution|charter)\b"),
    ("band", r"\b(band|boy band|girl group|duo|trio|quartet|vocal group|pop group|rock group|music group|"
             r"musical group|hip hop group)\b"),
    ("club", r"\b(football club|club|team|league)\b"),
    ("script", r"\b(writing system|script|alphabet|syllabary|hieroglyphs|abjad|abugida|logography|"
               r"phonetic notation)\b"),
    ("language", r"\b(constructed language|auxiliary language|international language)\b"),
    ("standard", r"\b(classification system|classification|protocol|file format|barcode|matrix barcode|standard|communication code|"
                 r"wireless network)\b"),
    ("currency", r"\b(currency|cryptocurrency|digital cash|coin)\b"),
    ("vehicle", r"\b(smartphone|media player|car|automobile|car model|muscle car|rifle|assault rifle|tank|"
                r"destroyer|class of .*ships|helicopter|aircraft|airliner|fighter|locomotive|motorcycle|"
                r"firearm|handgun|pistol|machine gun)\b"),
    ("sport", r"\b(sport|martial art|board game|card game|tabletop game|party game|social deduction game|"
              r"form of .*wrestling)\b"),
    ("theory", r"\b(scientific theory|theory|hypothesis)\b"),
    ("website", r"\b(website|web site|encyclopedia|social network|social media|blogging|search engine|"
                r"video-sharing|online service|web portal)\b"),
    ("invention", r"\b(device|toy|instrument|weapon|tool|machine|appliance|gadget)\b"),
    ("food", r"\b(dish|salad|cocktail|food|drink|beverage|sauce|dessert|cake|sandwich|spread|cheese|"
             r"soft drink|candy|confectionery|biscuit|cookie|pastry)\b"),
    ("software", r"\b(software|browser|operating system|app|application|website|web site|social network|"
                 r"search engine|platform|file format|format|protocol|programming language|encoding|"
                 r"service|online|streaming|engine|text editor|editor)\b"),
    ("computer", r"\b(computer|supercomputer)\b"),
    ("company", r"\b(company|manufacturer|corporation|conglomerate|brand|bank|airline|retailer|chain|"
                r"studio|label|firm|agency|enterprise|automaker|carmaker|publisher|network|broadcaster)\b"),
    ("event", r"\b(war|battle|revolution|rebellion|uprising|siege|campaign|invasion|crisis|conflict|operation|"
              r"genocide|massacre|expedition|movement|migration|scandal|famine|pandemic|epidemic|"
              r"persecution|occupation|blockade|airlift|race|reformation|renaissance|era|period|age|"
              r"dynasty|reign|rule|purge|terror|protests?|strike|riots?|exodus|crusade|mission|program|"
              r"programme|space program|expeditions|incarceration|internment|killing|murders|deportation|"
              r"repression|resistance|revolt|insurrection|mutiny|coup|coup d'état|independence|secession|"
              r"insurgency|boycott|sit-in|march|lockdown|bubble|mania|recession|depression)\b"),
    ("tournament", r"\b(multi-sport event|sporting event|sports event|tournament|championship|cup|games|olympics|open|competition|contest|festival|"
                   r"award|awards|prize|ceremony|grand prix)\b"),
    ("settlement", r"\b(city|capital|town|borough|village|municipality|metropolis)\b"),
    ("polity", r"\b(empire|kingdom|country|state|republic|caliphate|sultanate|khanate|confederation|"
               r"union|federation|principality|duchy|colony|regime)\b"),
    ("bomb", r"\b(nuclear bomb|thermonuclear bomb|hydrogen bomb|aerial bomb|atomic bomb|bomb)\b"),
    ("family", r"\b(royal house|noble house|imperial house|royal family|noble family|dynasty|clan)\b"),
    ("legislature", r"\b(upper house|lower house|legislature|parliament|legislative chamber|senate|congress)\b"),
    ("party", r"\b(political party|party)\b"),
    ("ship", r"\b(cruise ship|ocean liner|passenger ship|battleship|aircraft carrier|warship|frigate|"
             r"submarine|steamship|freighter|tanker|ship|vessel|liner)\b"),
    ("institution", r"\b(university|college|school|institute|academy|research university|seminary)\b"),
    ("structure", r"\b(tower|bridge|temple|mosque|church|cathedral|basilica|chapel|castle|palace|fort|"
                  r"stadium|arena|square|monument|memorial|airport|museum|skyscraper|building|wall|canal|"
                  r"dam|pyramid|amphitheatre|amphitheater|opera house|theatre|school|university|college|"
                  r"hotel|station|clock|tomb|mausoleum|shrine|abbey|monastery|observatory|lighthouse|park|"
                  r"railway|metro|subway|tunnel|road|highway|hospital|prison|residence|house|centre|center|venue|"
                  r"concert hall|hall|gallery|library|zoo|botanical garden|gardens?|fountain|gate|arch|"
                  r"skyline|mall|market|port|harbour|harbor)\b"),
    ("spacecraft", r"\b(spacecraft|satellite|telescope|space probe|probe|rover|space station|lander|"
                   r"orbiter|capsule|rocket)\b"),
    ("concept", r"\b(paradox|concept|theory|term|idea|principle|plot device|grouping|phenomenon|"
                r"ideology|philosophy|doctrine|law|fallacy|effect|equation|theorem)\b"),
]


# Each pattern also matches its plural: "group of paintings", "three novels", "pyramids".
COMPILED = [(kind, re.compile(pattern[:-3] + r")(?:e?s)?\b" if pattern.endswith(")\\b") else pattern))
            for kind, pattern in KINDS]
HEAD_END = re.compile(r"\s+(?:of|by|in|that|which|from|for|with|on|at|to|used|developed|directed|written|"
                      r"created|made|founded|based|located|between|during|about|against|where|who)\s+|[,;(:]")
OWNER = re.compile(r"\b(company|corporation|conglomerate)\b")  # "video game company" is a company


WORKS = {"film", "tv", "album", "song", "music", "game", "painting", "sculpture", "photo", "written",
         "periodical", "software", "website", "character"}
EVENT_TITLE = re.compile(r"\b(War|Wars|Revolution|Rebellion|Uprising|Revolt|Crusades?|Conquest|Invasion|Genocide|"
                         r"Massacre|Siege|Battle)\b")


def kind_of(description: str | None, tag: str | None, domain: str, title: str = "") -> str:
    kind = _kind_of(description, tag, domain, title)
    # "The Napoleonic Wars" is an event whatever stray word its description has, unless it is a
    # film or book called that ("War and Peace", "Star Wars").
    if kind not in WORKS and kind != "event" and EVENT_TITLE.search(title):
        return "event"
    return kind


def _kind_of(description: str | None, tag: str | None, domain: str, title: str = "") -> str:
    # The title helps only when there is no description ("Sydney Opera House").
    text = f"{tag or ''} {description or title}".lower()
    if OWNER.search(text):
        return "company"
    if re.search(r"\bpolitical party\b", text):
        return "party"
    # The head noun names the thing: "American photo sharing website" is a website, "Empire with
    # monarchs from the Ottoman dynasty" an empire. It is the last keyword before "of", "by",
    # "that", a comma and so on; failing that, the first keyword anywhere ("group of paintings").
    head = HEAD_END.split(text.strip(), maxsplit=1)[0]
    best = None
    for kind, pattern in COMPILED:
        for m in pattern.finditer(head):
            if best is None or m.end() > best[0]:
                best = (m.end(), kind)
    if best:
        return best[1]
    # Wikidata's class says it is an event or a person: trust that over a stray word later on
    # ("colonial revolt that ... founded the United States" is not a state).
    if domain in ("occurrence", "violence", "disaster", "human"):
        return DOMAIN_KIND[domain]
    for kind, pattern in COMPILED:
        if pattern.search(text):
            return kind
    return DOMAIN_KIND.get(domain, "other")


DOMAIN_KIND = {
        "screen_or_record": "film", "software": "software", "structure": "structure",
        "settlement": "settlement", "polity": "polity", "organization": "company",
        "occurrence": "event", "violence": "event", "disaster": "event", "work": "work",
        "spaceflight": "spacecraft", "human": "person",
}


DISCOVERY_VERBS = {
    "Discovery of": "was discovered", "Invention of": "was invented", "Proposal of": "was proposed",
    "Synthesis of": "was first synthesized", "Identification of": "was identified",
    "Rediscovery of": "was rediscovered", "Creation of": "was devised",
}


def predicate(prop: str, kicker: str, domain: str, kind: str) -> str | None:
    """The verb phrase for this card, or None when no honest sentence fits."""
    if prop == "P569":
        return "was born"
    if prop == "P570":
        return "died"
    if prop == "P575":
        return DISCOVERY_VERBS.get(kicker)
    if prop == "P585":
        return ""  # an event named by its title: "The Battle of Hastings"
    if prop == "P1619":
        return "entered service" if kind == "ship" else "opened"
    if prop == "P1191":
        return "premiered"
    if prop == "P619":
        return "was launched"
    if prop in ("P580", "P582"):
        start = prop == "P580"
        if kind == "ship":
            # A ship filed under disasters left service by sinking: "SS Edmund Fitzgerald sank".
            return "entered service" if start else ("sank" if domain == "disaster" else None)
        if kind == "tournament":
            return "was first held" if start else None
        if kind == "event" or domain in ("violence", "disaster"):
            if kind in ("concept", "structure"):
                return None
            return "began" if start else "ended"
        if kind in ("company", "club", "periodical") and start:
            return "was founded"
        if kind == "band":
            return "formed" if start else "broke up"
        if kind in ("polity",):
            return "was founded" if start else "came to an end"
        if kind == "tv":
            return "premiered" if start else "ended"
        if kind == "character" and start:
            return "first appeared"
        return None  # "the Tokyo Imperial Palace began", "the Fermi paradox began"
    if prop == "P577":
        return {
            "film": "was released", "tv": "premiered", "album": "was released", "song": "was released",
            "game": "was released", "software": "was released", "music": "premiered",
            "painting": "was first shown", "photo": "was published", "treaty": "was signed",
            "website": "was launched", "written": "was published", "legal": "was adopted",
            "standard": "was introduced", "vehicle": "was introduced", "theory": "was proposed",
            "sculpture": "was unveiled", "periodical": "was first published",
            "album_or_record": "was released",
        }.get(kind, "was published" if kind in ("work", "other", "character") else None)
    if prop == "P571":
        # The date's own name ("construction") only decides when the thing's kind does not.
        if kind == "structure" or (kicker == "Construction of" and kind in ("other", "settlement")):
            return "was built"
        return {
            "painting": "was painted", "sculpture": "was sculpted", "photo": "was taken",
            "written": "was written", "song": "was written", "music": "was composed",
            "character": "first appeared", "periodical": "was founded", "company": "was founded",
            "club": "was founded", "band": "formed", "settlement": "was founded",
            "polity": "was founded", "software": "was first released", "game": "was released",
            "film": "was made", "tv": "premiered", "album": "was recorded",
            "event": "began", "tournament": "was first held", "treaty": "was signed", "institution": "was founded", "party": "was founded", "ship": "was built", "family": "was founded", "legislature": "was established", "bomb": "was detonated",
            "website": "was launched", "invention": "was invented", "food": "was invented",
            "computer": "was built", "spacecraft": "was built", "legal": "was adopted",
            "inscription": "was inscribed", "flag": "was adopted", "script": "first appeared",
            "language": "was created", "standard": "was introduced", "currency": "was introduced",
            "vehicle": "was introduced", "sport": "was invented", "theory": "was proposed",
            # "work" and "other" are too vague to say what happened ("Lego was created"): dropped.
        }.get(kind)
    if prop == "P576":
        if kind == "structure" or (kicker == "Destruction of" and kind == "other"):
            return "was destroyed"
        if kind == "ship":
            return None  # decommissioned, scrapped or sunk: the date does not say which
        return {
            "polity": "came to an end", "family": "came to an end", "band": "broke up", "company": "was dissolved",
            "club": "was dissolved", "periodical": "closed", "settlement": None,
        }.get(kind, "was dissolved")
    return None


# When Wikipedia's first sentence is unavailable: names that take "the".
THE_HEAD = re.compile(r"^(United Nations|United States|(Kingdom|Empire|Republic|Duchy|Principality|Sultanate|"
                      r"Caliphate|Khanate) of|Battle|Siege|Sinking|Assassination|Fall|Treaty|Bombing|Burning|Great|Statue|Death|"
                      r"Destruction|Partition|Invasion|Conquest|Massacre|Signing|Coronation|Wreck|Eruption|"
                      r"Collapse|Execution|Trial|Storming|Liberation|Siege|Dissolution|Unification)\b")
THE_TAIL = re.compile(r"\b(War|Revolution|Rebellion|Uprising|Crisis|Empire|Republic|Kingdom|Dynasty|Expedition|"
                      r"Movement|Disaster|Massacre|Tower|Bridge|Palace|Cathedral|Museum|Canal|Wall|Games|Cup|"
                      r"Accords?|Treaty|Act|Agreement|Plan|Project|Pyramid|Temple|Mosque|Abbey|Union|"
                      r"Conference|Affair|Incident|Riots?|Strike|Spill|Fire|Flood|Earthquake|Tsunami|Famine|"
                      r"Blitz|Holocaust|Reformation|Renaissance|Enlightenment|Age|Era|Mission|Monument|Memorial)$"
                      r"|\b(conquest|invasion|siege|partition|occupation|unification) of\b")


ALWAYS_THE = re.compile(r"^(Crisis|Siege|Battle|Fall|Sack|Treaty|Conquest|Partition|Invasion|Assassination|"
                        r"Sinking|Burning|Destruction|Bombing|Storming|Liberation|Unification|Dissolution|"
                        r"Annexation|Occupation|Siege|Massacre|Eruption) (of|in|at|on)\b", re.I)


def subject(title: str, lead: dict | None, kind: str) -> tuple[bool, str]:
    """(takes "the", name as written mid-sentence)."""
    name = title
    if lead and lead.get("bold") and lead["bold"].casefold() == title.casefold():
        name = lead["bold"]  # keeps Wikipedia's casing: "euro", "siege of Leningrad"
    if name.lower().startswith("the "):
        return False, name
    if kind == "person":
        return False, name
    if kind == "ship" and not re.match(r"(RMS|HMS|USS|SS|MS|HMHS|RMS) ", name):
        return True, name  # "the Titanic", but "HMS Victory"
    if re.fullmatch(r"[A-Z0-9/&.\- ]+", name):
        return False, name  # acronyms: "HIV/AIDS", "NASA"
    if name[:1].islower() and not re.search(r"[A-Z]", name) and kind not in ("sport", "script", "language", "food", "currency", "concept"):
        return True, name  # common nouns: "the printing press", "the internet"
    if ALWAYS_THE.search(name):  # "the crisis in Venezuela", whatever the article's lead says
        return True, name
    if lead is not None:
        return bool(lead.get("the")), name
    return bool(THE_HEAD.search(name) or THE_TAIL.search(name)), name


SINGULAR_S = re.compile(r"(ss|us|is|ics|Series|Species|States|Nations|Emirates|Netherlands|Philippines|Bahamas|"
                        r"Maldives|Seychelles|Comoros|Wales|Athens|Paris|Mons|News|Times|Libertadores|Rhodes|"
                        r"Angeles|Texas|Kansas|Arkansas|Illinois|Brussels|Marseilles|Versailles|Glacis|Mars|Venus)$")


PLURAL_KINDS = {"event", "tournament", "club", "band", "other", "structure", "treaty", "legal", "standard"}


def agree(name: str, kind: str, pred: str) -> str:
    """"The Olympic Games were first held": a plural name takes "were". Titles of works stay
    singular ("Metamorphoses was written"), and so do "League of Nations", "United States"."""
    # Only kinds whose plural-looking names are real plurals: teams, bands, the Games, wars.
    # People, companies ("General Motors"), places and works keep "was".
    if not pred.startswith("was ") or kind not in PLURAL_KINDS or "&" in name:
        return pred
    head = re.split(r" (?:of|and the|for|in|on) ", name, maxsplit=1)[0].strip()
    last = head.split()[-1] if head.split() else ""
    plural = last.endswith("s") and not last.endswith("'s") and not SINGULAR_S.search(head)
    return "were " + pred[4:] if plural else pred


# Names that are already one moment: "the fall of the Western Roman Empire ended" says nothing.
MOMENT_NAME = re.compile(r"^(?:the\s+)?(Fall|Sack|Assassination|Sinking|Destruction|Dissolution|Collapse|Death|"
                         r"Burning|Bombing|Storming|Annexation|Partition|Unification|Breakup|Signing|Coronation|"
                         r"Execution|Abdication|Founding|Opening|Launch|Discovery|Invention)\b", re.I)


def fits(name: str, pred: str) -> bool:
    return not (pred in ("began", "ended", "came to an end") and MOMENT_NAME.match(name))


def sentence(the: bool, name: str, pred: str, start: bool = True) -> str:
    """"The Eiffel Tower was built" (start) or "the Eiffel Tower was built" (mid-sentence)."""
    s = (("the " if the else "") + name + (" " + pred if pred else "")).strip()
    return s[0].upper() + s[1:] if start else s
