from collections.abc import Callable
from typing import Any

import pytest

from brandcheck.checker import check
from brandcheck.edits import Suggestion, apply_edits, fact_problems, suggest
from brandcheck.findings import Edit
from brandcheck.rules import Brand

TEXT = "Die Miete kostet 89 Euro. Unser revolutionäres Rad steht in Kiel."
FINE = {"verdicts": [{"id": 1, "still_broken": [], "fact_changes": []}]}


def rewrite(new: str) -> dict[str, Any]:
    return {"rewrites": [{"id": 1, "replacement": new}]}


def run(text: str, brand: Brand, model: Any, lang: Any = "de") -> list[Suggestion]:
    return suggest(text, check(text, brand, lang=lang).findings, brand, lang, model)


def test_a_good_rewrite_is_offered(scripted: Callable[..., Any], wendelrad: Brand) -> None:
    [s] = run(TEXT, wendelrad, scripted(rewrite("Unser Rad steht in Kiel."), FINE))
    assert s.status == "offered"
    assert apply_edits(TEXT, [s.edit]) == "Die Miete kostet 89 Euro. Unser Rad steht in Kiel."


@pytest.mark.parametrize(
    ("bad", "problem"),
    [
        ("Unser einzigartiges Rad steht in Kiel.", "still breaks hype-words"),
        ("Unser Rad steht in Husum.", "a name is missing: Kiel"),
        ("Unsere 3 Räder stehen in Kiel.", "numbers changed"),
        ("Ihr Rad steht in Kiel, holen Sie es ab.", "still breaks say-du"),
        ("Unser Rad steht in Kiel, siehe www.a.example.", "link"),
        ("Unser revolutionäres Rad steht in Kiel.", "no change"),
    ],
)
def test_a_bad_rewrite_is_withheld_after_two_attempts(
    scripted: Callable[..., Any], wendelrad: Brand, bad: str, problem: str
) -> None:
    model = scripted(rewrite(bad), rewrite(bad))
    [s] = run(TEXT, wendelrad, model)
    assert s.status == "withheld"
    assert problem in "; ".join(s.problems)
    # Never reached the second reading, and the second attempt was told why.
    assert [task for task, _ in model.asked] == ["rewrite_passages"] * 2
    assert problem in model.asked[1][1]


def test_the_second_reading_can_withhold(scripted: Callable[..., Any], wendelrad: Brand) -> None:
    change = {"kind": "condition", "before": "", "after": "ab Mai"}
    doubt = {"verdicts": [{"id": 1, "still_broken": [], "fact_changes": [change]}]}
    good = rewrite("Unser Rad steht ab Mai in Kiel.")
    [s] = run(TEXT, wendelrad, scripted(good, doubt, good, doubt))
    assert s.status == "withheld"
    assert s.problems == ["condition changed: nothing -> ab Mai"]
    [s] = run(TEXT, wendelrad, scripted(good, doubt, good, {"verdicts": []}))
    assert s.status == "withheld"


def test_a_rewrite_must_not_break_a_rule_elsewhere(
    scripted: Callable[..., Any], wendelrad: Brand
) -> None:
    # The rewrite drops the note that the first sentence depends on.
    note = "Die Reichweite hängt von Beladung, Wind und Temperatur ab."
    text = f"Die Reichweite ist hoch. Revolutionär: {note}"
    [found] = run(text, wendelrad, scripted(*[rewrite("Das Rad ist neu.")] * 2))
    assert found.problems == ["still breaks range-note-de"]


def test_a_second_attempt_can_succeed(scripted: Callable[..., Any], wendelrad: Brand) -> None:
    model = scripted(rewrite("Rad in Husum."), rewrite("Unser Rad steht in Kiel."), FINE)
    [s] = run(TEXT, wendelrad, model)
    assert s.status == "offered"


def test_an_empty_answer_deletes_the_passage_and_its_space(
    scripted: Callable[..., Any], wendelrad: Brand
) -> None:
    text = "Eins. Das ist revolutionär. Zwei."
    [s] = run(text, wendelrad, scripted(rewrite(""), FINE))
    assert s.before == text[s.edit.start : s.edit.end]
    assert apply_edits(text, [s.edit]) == "Eins. Zwei."


def test_neighbouring_sentences_are_repaired_together(
    scripted: Callable[..., Any], wendelrad: Brand
) -> None:
    text = "Das ist revolutionär. Und es ist einzigartig. Wir sind in Kiel."
    [s] = run(text, wendelrad, scripted(rewrite("Das ist neu."), FINE))
    assert apply_edits(text, [s.edit]) == "Das ist neu. Wir sind in Kiel."


def test_ready_made_fixes_need_no_model(perlbrack: Brand) -> None:
    text = "Das perlkonto plus bringt Zinsen"
    found = run(text, perlbrack, None)
    assert [s.source for s in found] == ["rule", "rule"]
    assert apply_edits(text, [s.edit for s in found]) == (
        "Das PerlKonto Plus bringt Zinsen. Der Zinssatz ist variabel."
    )


@pytest.mark.parametrize(
    ("before", "after", "ok"),
    [
        ("Costs 1,000 euros.", "It costs 1,000 euros.", True),
        ("Costs 1,000 euros.", "Costs 1,00 euros.", False),
        ("Up 2.1 % now.", "Up 2.1% now.", True),
        ("Up 2.1% now.", "Up 2.1 now.", False),
        ("Ask Anna Petersen.", "Ask us.", False),
        ("Ask Anna Petersen.", "Please ask Anna Petersen.", True),
    ],
)
def test_facts_that_code_can_compare(before: str, after: str, ok: bool, wendelrad: Brand) -> None:
    assert (fact_problems(before, after, wendelrad, "en") == []) is ok


def test_a_polite_pronoun_is_not_a_name(wendelrad: Brand) -> None:
    assert fact_problems("Hier liegt Ihr Helm.", "Hier liegt dein Helm.", wendelrad, "de") == []


def test_overlapping_edits_are_refused() -> None:
    edits = [Edit(start=0, end=4, replacement="a"), Edit(start=3, end=5, replacement="b")]
    with pytest.raises(ValueError, match="overlap"):
        apply_edits("abcdef", edits)
