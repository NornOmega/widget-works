"""Context lines must read as finished phrases once the date is cut out."""
from pipeline.build_events import same_subject
from pipeline.context import context_line

CASES = {
    "1865 murder in Washington, D.C": "Murder in Washington, D.C.",
    "maritime disaster in the North Atlantic Ocean on the night of 14–15 April 1912": "Maritime disaster in the North Atlantic Ocean",
    "racially charged mass attack in Tulsa, Oklahoma, USA in May-June 1921": "Racially charged mass attack in Tulsa, Oklahoma, USA",
    "evacuation of Allied soldiers from the beaches and harbour of Dunkirk, France, between 27 May and 4 June 1940":
        "Evacuation of Allied soldiers from the beaches and harbour of Dunkirk, France",
    "period of societal collapse in the Mediterranean basin during the late 13th to 12th century BCE":
        "Period of societal collapse in the Mediterranean basin",
    "siege that took place in London from 30 April to 5 May 1980": "Siege in London",
    "1995 song by Coolio ft. L.V": "Song by Coolio ft. L.V.",
}


def test_cut_dates_leave_no_dangling_words():
    for description, want in CASES.items():
        assert context_line(description, lambda text: False) == want


def test_a_wikipedia_sentence_is_used_only_for_its_own_subject():
    assert same_subject("RMS Titanic", "Titanic")
    assert same_subject("Trinity", "Trinity (nuclear test)")
    assert same_subject("", "Anything")
    assert not same_subject("Super Luigi Bros.", "Super Mario Bros.")
