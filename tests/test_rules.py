from pathlib import Path

import pytest

from brandcheck.rules import Brand, RuleFileError, dump_brand, load_brand, parse_brand

HEAD = "schema_version: 1\nid: t\nname: T\nversion: 1.0.0\nrules:\n"
LENGTH = "  - {id: short, type: sentence_length, max_words: 9, why: x}\n"


@pytest.mark.parametrize(
    ("raw", "message"),
    [
        ("rules: [", "not valid YAML"),
        ("", "problems"),
        (HEAD + "  - {id: a, type: magic, why: x}\n", "magic"),
        (HEAD + LENGTH + LENGTH, "used twice: short"),
        (HEAD + "  - {id: a, type: sentence_length, max_words: 0, why: x}\n", "greater than 0"),
        (HEAD + "  - {id: a, type: sentence_length, max_word: 9, why: x}\n", "max_word"),
        (HEAD + "  - {id: a, type: sentence_length, max_words: 9}\n", "why"),
        (HEAD.replace("1.0.0", "v1") + LENGTH, "version"),
    ],
)
def test_a_broken_file_says_what_is_wrong(raw: str, message: str) -> None:
    with pytest.raises(RuleFileError, match=message):
        parse_brand(raw)


def test_a_missing_file_is_a_friendly_error(tmp_path: Path) -> None:
    with pytest.raises(RuleFileError, match="Cannot read"):
        load_brand(tmp_path / "none.yml")


def test_saving_and_loading_changes_nothing(wendelrad: Brand, perlbrack: Brand) -> None:
    for brand in (wendelrad, perlbrack):
        assert parse_brand(dump_brand(brand)) == brand


def test_the_fingerprint_changes_with_a_rule_even_if_the_version_does_not() -> None:
    one = parse_brand(HEAD + LENGTH)
    two = parse_brand(HEAD + LENGTH.replace("9", "8"))
    assert one.version == two.version
    assert one.fingerprint != two.fingerprint


def test_drafts_are_not_enforced() -> None:
    brand = parse_brand(HEAD + LENGTH.replace("why: x", "why: x, approval: {status: draft}"))
    assert brand.deterministic("en") == []
    assert brand.drafts == ["short"]
