"""The hand-written fixtures are shared with the browser: web/test/matcher.test.ts."""

import json
import re
from pathlib import Path
from typing import Any

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from brandcheck.checker import markdown_prose
from brandcheck.edits import apply_edits
from brandcheck.matcher import detect_language, match_rules
from brandcheck.rules import Brand, bundled_brands, load_brand

ROOT = Path(__file__).parents[1]
CASES = json.loads((ROOT / "fixtures" / "rules.json").read_text(encoding="utf-8"))["cases"]
BRANDS = [load_brand(p) for p in bundled_brands().values()]


def unmark(marked: str) -> tuple[str, list[tuple[int, int]]]:
    text, spans = "", []
    for part in re.split(r"(\[\[.*?\]\])", marked, flags=re.DOTALL):
        if part.startswith("[["):
            spans.append((len(text), len(text) + len(part) - 4))
            part = part[2:-2]
        text += part
    return text, spans


def brand_with(rule: dict[str, Any]) -> Brand:
    full = {"id": "rule", "why": "test", **rule}
    return Brand.model_validate(
        {"schema_version": 1, "id": "t", "name": "T", "version": "1.0.0", "rules": [full]}
    )


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_shared_fixture(case: dict[str, Any]) -> None:
    text, spans = unmark(case["marked"])
    findings = match_rules(text, brand_with(case["rule"]), case["lang"])
    assert [(f.start, f.end) for f in findings] == spans
    assert all(text[f.start : f.end] == f.quote for f in findings)
    fixes = [f.fix for f in findings if f.fix]
    assert apply_edits(text, fixes) == case.get("fixed", text)


@given(st.text(alphabet="aeSiedu Ihrn.!?\n#-*1%ä\u0308\u00ad🚲„“'’@/:", max_size=80))
@settings(max_examples=300, deadline=None)
def test_spans_always_quote_the_text(text: str) -> None:
    for brand in BRANDS:
        for lang in ("de", "en"):
            for f in match_rules(text, brand, lang):
                assert 0 <= f.start < f.end <= len(text)
                assert text[f.start : f.end] == f.quote


def test_a_ready_made_fix_removes_its_finding() -> None:
    text = "Das perlkonto plus ist kostenlos. Zinsen gibt es auch!"
    brand = next(b for b in BRANDS if b.id == "perlbrack")
    findings = match_rules(text, brand, "de")
    assert {f.rule_id for f in findings} == {
        "product-names", "fee-wording", "rate-note-de", "no-exclamation-marks",
    }  # fmt: skip
    fixed = apply_edits(text, [f.fix for f in findings if f.fix])
    assert match_rules(fixed, brand, "de") == []


@pytest.mark.parametrize(
    ("text", "lang"),
    [("Wir öffnen am Montag.", "de"), ("We open on Monday.", "en"), ("", "en"), ("Größe", "de")],
)
def test_language(text: str, lang: str) -> None:
    assert detect_language(text) == lang


def test_markdown_keeps_offsets_and_hides_code() -> None:
    text = (
        "---\ntitle: Gratis testen\nslug: gratis\n---\n"
        "Nimm `gratis` und [hier](/gratis).\n```\ngratis\n```\nAlles gratis.\n"
    )
    prose = markdown_prose(text)
    assert len(prose) == len(text)
    assert [m.start() for m in re.finditer("(?i)gratis", prose)] == [
        text.index("Gratis"),
        text.rindex("gratis"),
    ]
