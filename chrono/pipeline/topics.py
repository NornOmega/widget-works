"""Topics for the game's topic modes: each event gets at most one, from what kind of thing it is,
its Wikidata description and the Wikipedia vital-article lists it is on. An event that fits none
plays only in the mixed mode."""
import re

TOPICS = ["screen", "music", "books_art", "war", "politics", "science", "places", "sport"]

def _has(text, words):
    return re.search(r"\b(" + "|".join(words) + r")", text) is not None

WAR = ["war", "wars", "battle", "siege", "invasion", "conquest", "conquests", "massacre", "uprising", "rebellion",
       "revolt", "insurgency", "coup", "military", "army", "armed forces", "navy", "theatre", "theater of",
       "offensive", "campaign", "genocide", "bombing", "attack", "assassination", "occupation", "crusade",
       "raid", "blitz", "armistice", "nuclear test", "nuclear weapon", "terror", "mutiny", "insurrection", "guerrilla"]
POLITICS = ["revolution", "treaty", "independence", "election", "constitution", "parliament", "congress",
            "protest", "boycott", "movement", "law", "act of", "declaration", "empire", "kingdom", "dynasty",
            "republic", "union", "country", "state", "sovereign", "court", "party", "government", "summit",
            "reform", "abolition", "suffrage", "civil rights", "colonis", "coloniz", "partition", "unification",
            "reign", "accession", "council", "organization", "organisation", "united nations", "league of",
            "monarchy", "secession", "annexation", "referendum", "agreement", "accords", "conference", "pact"]
POLITICIAN = ["politician", "president", "prime minister", "king", "queen", "emperor", "empress", "monarch",
              "pharaoh", "sultan", "tsar", "czar", "pope", "statesman", "dictator", "chancellor", "senator",
              "governor", "activist", "leader", "ruler", "royal", "prince", "princess", "duke", "consort",
              "first lady", "shah", "caliph", "revolutionary", "diplomat", "lawyer", "judge"]
SPORT_P = ["footballer", "football", "soccer", "basketball", "baseball", "boxer", "tennis", "golfer", "athlete",
           "cricketer", "racing driver", "swimmer", "sprinter", "wrestler", "skater", "hockey", "cyclist", "chess", "olympic", "quarterback", "jockey", "gymnast", "sportsperson", "coach"]
SPORT = ["super bowl", "world cup", "olympic", "football", "soccer", "uefa", "fifa", "nba", "nfl",
         "mlb", "nhl", "grand prix", "formula one", "tour de france", "wimbledon", "premier league", "bundesliga",
         "la liga", "serie a", "football league", "cup final", "stadium", "sports", "sport ", "racing", "indycar",
         "marathon", "boxing", "cricket", "rugby", "baseball", "basketball", "tennis", "golf", "volleyball",
         "ice hockey", "wrestling", "athletics", "grand slam", "world series", "stanley cup", "match"]
SOLDIER = ["general", "admiral", "military", "soldier", "commander", "warlord", "conqueror", "field marshal",
           "officer", "marshal", "samurai", "guerrilla"]
SCREEN_P = ["actor", "actress", "film", "director", "comedian", "television", "screenwriter", "filmmaker",
            "presenter", "animator", "youtuber", "entertainer", "talk show", "producer"]
MUSIC_P = ["singer", "musician", "rapper", "composer", "songwriter", "guitarist", "pianist", "band",
           "drummer", "conductor", "dj", "record producer", "violinist", "bassist", "vocalist", "opera"]
ARTS_P = ["writer", "novelist", "poet", "painter", "sculptor", "author", "playwright", "artist", "architect",
          "illustrator", "cartoonist", "photographer", "philosopher", "essayist", "dramatist", "journalist"]
SCIENCE_P = ["scientist", "physicist", "chemist", "mathematician", "inventor", "engineer", "astronomer",
             "biologist", "physician", "naturalist", "astronaut", "cosmonaut", "computer", "economist",
             "psychologist", "geologist", "botanist", "entrepreneur", "businessman", "businesswoman", "programmer"]
SCIENCE = ["spacecraft", "space", "satellite", "telescope", "rocket", "computer", "software", "internet",
           "programming", "chemical element", "planet", "comet", "asteroid", "moon", "galaxy", "theory",
           "vaccine", "disease", "virus", "pandemic", "epidemic", "medical", "engine", "device", "machine",
           "technology", "operating system", "video game", "console", "smartphone", "website", "web ",
           "social network", "search engine", "nuclear", "physics", "mathematic", "experiment", "spaceflight",
           "landing", "mission", "aircraft", "airplane", "car", "automobile", "locomotive", "railway",
           "company", "corporation", "manufacturer", "brand", "app", "algorithm", "neural", "artificial intelligence"]
PLACES = ["city", "town", "capital", "village", "island", "mountain", "river", "lake", "canal", "bridge",
          "tower", "stadium", "arena", "palace", "castle", "cathedral", "church", "mosque", "temple",
          "monument", "skyscraper", "building", "airport", "station", "terminal", "park", "museum",
          "wall", "fortification", "fortress", "pyramid", "world heritage", "dam", "tunnel", "square",
          "statue", "lighthouse", "opera house", "theatre in", "hotel", "university", "library", "zoo",
          "volcan", "earthquake", "eruption", "tsunami", "hurricane", "flood", "fire of", "great fire"]

def topic_of(ev: dict):
    kind = ev.get("kind") or ""
    cat = ev.get("category") or ""
    dom = ev.get("domain") or ""
    desc = " " + (ev.get("description") or "").lower() + " "
    name = (ev.get("subject") or ev.get("name") or "").lower()
    text = desc + " " + name + " " + (ev.get("tag") or "").lower()
    lists = " ".join(ev.get("lists") or [])

    if cat == "people" or ev.get("person"):
        # The first occupation named in the description is the one people know them for.
        best = None
        for topic, words in (("war", SOLDIER), ("politics", POLITICIAN), ("music", MUSIC_P), ("screen", SCREEN_P),
                             ("science", SCIENCE_P), ("books_art", ARTS_P), ("sport", SPORT_P)):
            m = re.search(r"\b(" + "|".join(words) + r")", desc)
            if m and (best is None or m.start() < best[0]):
                best = (m.start(), topic)
        if best:
            return best[1]
        for key, topic in (("Military personnel", "war"), ("Politicians and leaders", "politics"),
                           ("Religious figures", "politics"), ("Entertainers, directors", "screen"),
                           ("musicians, and composers", "music"), ("Scientists, inventors", "science"),
                           ("Writers and journalists", "books_art"), ("Philosophers", "books_art"),
                           ("Sports figures", "sport")):
            if key in lists:
                return topic
        return None
    if _has(desc + " " + name, SPORT) and not _has(text, WAR) and kind != "software" and dom != "software" \
            and not _has(desc, ["video game", "console", "board game", "card game", "university", "college", "song contest"]):
        return "sport"
    if _has(desc + " " + name, ["song contest", "eurovision"]):
        return "music"
    if kind in ("song", "music", "band", "album") or _has(desc, ["album", "single by", "song by", "musical", "opera ",
                                                               "band", "music group", "duo", "boy band", "girl group",
                                                               "rapper", "symphony", "concerto", "music festival"]):
        if kind not in ("film", "tv"):
            return "music"
    if kind in ("film", "tv") or cat == "screen" and kind not in ("software", "website") and dom != "software":
        if _has(desc, ["video game", "game"]) and kind not in ("film", "tv"):
            return "science"
        return "screen"
    if cat == "science" or dom in ("software", "spaceflight", "discovery", "invention") or kind in ("software", "spacecraft", "invention"):
        return "science"
    if cat in ("world_events", "disasters") or dom in ("violence", "occurrence", "disaster"):
        if _has(text, WAR) or dom == "violence":
            return "war"
        if _has(text, POLITICS):
            return "politics"
        if _has(text, PLACES):
            return "places"
        if _has(text, SCIENCE):
            return "science"
        return None
    if cat == "buildings" or kind == "structure":
        if kind == "spacecraft":
            return "science"
        return "places"
    if cat == "states_orgs":
        if dom in ("polity", "settlement"):
            return "places" if dom == "settlement" or _has(desc, ["city", "town", "capital"]) else "politics"
        if _has(desc, ["armed forces", "military", "army", "navy", "air force", "militia", "paramilitary"]):
            return "war"
        if _has(desc, SCIENCE):
            return "science"
        if _has(desc, POLITICS) or _has(desc, ["political", "agency", "intelligence", "police", "court", "bank"]):
            return "politics"
        if _has(desc, ["newspaper", "magazine", "publisher", "comedy group", "theatre company"]):
            return "books_art"
        return None
    if cat == "books_art":
        if kind == "structure" or _has(desc, PLACES):
            return "places"
        if _has(desc, ["comic", "film", "television", "animated"]) and kind not in ("written",):
            return "screen" if _has(desc, ["film", "television"]) else "books_art"
        return "books_art"
    return None
