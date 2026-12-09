"""Cards read as plain sentences: the verb fits the thing, and "the" goes where English puts it."""
from pipeline.wording import kind_of, predicate, sentence, subject


def say(prop, kicker, domain, title, description, lead=None):
    kind = kind_of(description, None, domain, title)
    pred = predicate(prop, kicker, domain, kind)
    if pred is None:
        return None
    the, name = subject(title, lead, kind)
    return sentence(the, name, pred)


def test_the_verb_fits_the_thing():
    assert say("P571", "Creation of", "work", "Mona Lisa", "painting by Leonardo da Vinci") == "Mona Lisa was painted"
    assert say("P571", "Construction of", "structure", "Great Pyramid of Giza", "pyramid in Egypt",
               {"the": True, "bold": "Great Pyramid of Giza"}) == "The Great Pyramid of Giza was built"
    assert say("P577", "Publication of", "work", "Nineteen Eighty-Four", "novel by George Orwell") == \
        "Nineteen Eighty-Four was published"
    assert say("P577", "Release of", "screen_or_record", "Jaws", "1975 film by Steven Spielberg") == "Jaws was released"
    assert say("P571", "Founding of", "organization", "The Beatles", "English rock band") == "The Beatles formed"
    assert say("P580", "Start of", "occurrence", "World War I", "global war, 1914–1918",
               {"the": False, "bold": "World War I"}) == "World War I began"
    assert say("P571", "Creation of", "work", "Wikipedia", "free multilingual online encyclopedia") == "Wikipedia was launched"
    assert say("P571", "Creation of", "work", "Treaty of Versailles", "peace treaty that ended World War I") == \
        "The Treaty of Versailles was signed"
    assert say("P571", "Creation of", "work", "Minnie Mouse", "Disney cartoon character") == "Minnie Mouse first appeared"


def test_no_sentence_rather_than_a_wrong_one():
    assert say("P580", "Start of", "work", "Fermi paradox", "contradiction between estimates and lack of evidence") is None
    assert say("P571", "Creation of", "work", "Lego", "construction toy") == "Lego was invented"
    assert say("P571", "Creation of", "work", "My Little Pony", "entertainment franchise developed by Hasbro") is None
    assert say("P571", "Creation of", "other", "Moore's law", "observation on the growth of integrated circuits") is None


def test_the_and_casing_come_from_wikipedia():
    assert subject("Euro", {"the": True, "bold": "euro"}, "other") == (True, "euro")
    assert subject("Siege of Leningrad", {"the": True, "bold": "siege of Leningrad"}, "event") == \
        (True, "siege of Leningrad")
    assert subject("Woodstock", {"the": False, "bold": "Woodstock"}, "event") == (False, "Woodstock")
    assert subject("The Godfather", None, "film") == (False, "The Godfather")
    assert subject("Napoleon", {"the": True, "bold": "Napoleon"}, "person") == (False, "Napoleon")


def test_without_wikipedia_common_names_still_get_the():
    assert subject("Kingdom of Kush", None, "polity")[0]
    assert subject("Dutch Golden Age", None, "event")[0]
    assert subject("Roman conquest of the Iberian Peninsula", None, "event")[0]
    assert not subject("Woodstock", None, "event")[0]
    assert sentence(True, "Eiffel Tower", "was built", start=False) == "the Eiffel Tower was built"


def test_plurals_and_more_kinds():
    assert say("P571", "Construction of", "work", "Great Pyramid of Giza",
               "oldest and largest of the three pyramids in the Giza Necropolis") == "The Great Pyramid of Giza was built"
    assert say("P571", "Creation of", "work", "The Scream", "group of paintings by Edvard Munch") == "The Scream was painted"
    assert say("P571", "Creation of", "work", "QR code", "type of matrix barcode") == "QR code was introduced"
    assert say("P571", "Creation of", "work", "Rosetta Stone", "ancient Egyptian stele with inscriptions",
               {"the": True, "bold": "Rosetta Stone"}) == "The Rosetta Stone was inscribed"
    assert say("P571", "Creation of", "work", "Hangul", "alphabetic writing system for Korean",
               {"the": False, "bold": "Hangul"}) == "Hangul first appeared"
    assert say("P580", "Start of", "occurrence", "Crisis in Venezuela", "ongoing crisis",
               {"the": False, "bold": "crisis"}) == "The Crisis in Venezuela began"


def test_plural_names_take_were():
    from pipeline.wording import agree
    assert agree("Olympic Games", "tournament", "was first held") == "were first held"
    assert agree("Galápagos Islands", "other", "was discovered") == "were discovered"
    assert agree("New York Yankees", "club", "was founded") == "were founded"
    assert agree("League of Nations", "company", "was founded") == "was founded"
    assert agree("United States", "polity", "was founded") == "was founded"
    assert agree("World Series", "tournament", "was first held") == "was first held"
    assert agree("Metamorphoses", "written", "was written") == "was written"
    assert agree("Napoleonic Wars", "event", "began") == "began"


def test_wars_are_events_unless_they_are_films():
    assert kind_of("series of wars in Europe", None, "polity", "Napoleonic Wars") == "event"
    assert kind_of("1977 film by George Lucas", None, "screen_or_record", "Star Wars") == "film"


def test_what_a_thing_is_beats_which_date_it_is():
    assert say("P571", "Construction of", "organization", "Conservative Party",
               "centre-right to right-wing political party in the United Kingdom") == "Conservative Party was founded"
    assert say("P571", "Creation of", "work", "House of Bourbon", "European royal house of French origin") == \
        "House of Bourbon was founded"
    assert say("P1619", "Opening of", "structure", "Costa Concordia", "cruise ship operated by Costa Crociere") == \
        "The Costa Concordia entered service"


def test_context_line_adds_stars_and_falls_back_to_wikipedia():
    from pipeline.context import context_line, with_credits
    never = lambda text: False
    assert with_credits("Film directed by Joss Whedon", "film", {"cast": ["Robert Downey Jr.", "Chris Evans"]}, never) == \
        "Film directed by Joss Whedon, starring Robert Downey Jr. and Chris Evans"
    assert with_credits("Action role-playing video game", "game", {"developer": ["Warhorse Studios"]}, never) == \
        "Action role-playing video game by Warhorse Studios"
    assert context_line("racket sport", never,
                        "Tennis is a racket sport that is played either individually or between two teams") == \
        "Racket sport that is played either individually or between two teams"
    assert context_line("American actor", never, "Humphrey Bogart was an American actor") == "American actor"
