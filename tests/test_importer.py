from collections.abc import Callable
from datetime import date
from typing import Any

import pytest

from brandcheck.importer import MAX_CHARACTERS, decide, import_guideline
from brandcheck.rules import RuleFileError, dump_brand, parse_brand

DOCUMENT = "Wir sagen du.\nEin Satz hat höchstens zwölf Wörter."
NOTHING = dict.fromkeys("terms when any_of names max_words form char max rule breaks fine".split())


def draft(**changes: Any) -> dict[str, Any]:
    base = {"id": "short", "type": "sentence_length", "severity": "warning", "lang": ["de"]}
    text = {"why": "x", "source_quote": "Ein Satz hat höchstens zwölf Wörter."}
    return base | text | NOTHING | {"max_words": 12} | changes


def test_imported_rules_wait_for_a_person(scripted: Callable[..., Any]) -> None:
    say_du = draft(id="du", type="address", form="du", max_words=None, source_quote="Wir sagen du.")
    model = scripted({"rules": [draft(), say_du]})
    result = import_guideline(DOCUMENT, "acme", "Acme", model)
    saved = parse_brand(dump_brand(result.brand))
    assert saved.drafts == ["short", "du"]
    assert saved.deterministic("de") == []

    decided = decide(saved, {"short"}, {"du"}, "Kim", date(2026, 1, 2))
    [rule] = parse_brand(dump_brand(decided)).deterministic("de")
    assert rule.approval is not None
    assert (rule.approval.by, rule.approval.on) == ("Kim", date(2026, 1, 2))


def test_undecided_rules_stay_drafts(scripted: Callable[..., Any]) -> None:
    result = import_guideline(DOCUMENT, "acme", "Acme", scripted({"rules": [draft()]}))
    assert decide(result.brand, set(), set(), "Kim", date.today()).drafts == ["short"]


def test_unusable_drafts_are_reported_not_hidden(scripted: Callable[..., Any]) -> None:
    rules = [
        draft(),
        draft(id="made-up", source_quote="Wir sagen Sie."),
        draft(id="incomplete", max_words=None),
        draft(),
    ]
    result = import_guideline(DOCUMENT, "acme", "Acme", scripted({"rules": rules}))
    assert [r.id for r in result.brand.rules] == ["short"]
    assert [s.split(":")[0] for s in result.skipped] == ["made-up", "incomplete", "short"]


def test_documents_that_cannot_work(scripted: Callable[..., Any]) -> None:
    with pytest.raises(RuleFileError, match="empty"):
        import_guideline(" ", "a", "A", scripted())
    with pytest.raises(RuleFileError, match="Split it"):
        import_guideline("x" * (MAX_CHARACTERS + 1), "a", "A", scripted())
    with pytest.raises(RuleFileError, match="No usable rule"):
        import_guideline("Nur ein Logo.", "a", "A", scripted({"rules": []}))
    with pytest.raises(RuleFileError, match="Cannot build"):
        import_guideline(DOCUMENT, "Not An Id", "A", scripted({"rules": [draft()]}))
