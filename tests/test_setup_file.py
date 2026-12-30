"""The file that the website saves has to work on the command line as it is."""

import copy
import json
from datetime import date
from pathlib import Path
from typing import Any

import pytest
from typer.testing import CliRunner

from brandcheck.cli import app
from brandcheck.content import read_content
from brandcheck.franchise import match_item, normal_phone, same_phone
from brandcheck.network import load_network
from brandcheck.rules import RuleFileError, parse_brand

FIXTURES = Path(__file__).parents[1] / "fixtures"
SETUPS = json.loads((FIXTURES / "setups.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", SETUPS["cases"], ids=lambda c: c["name"])
def test_same_verdict_as_the_website(case: dict[str, Any], tmp_path: Path) -> None:
    data = copy.deepcopy(SETUPS["base"])
    if case["path"]:
        *way, last = case["path"]
        place: Any = data
        for key in way:
            place = place[key]
        place[last] = case["value"]
    path = tmp_path / "setup.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    if case["valid"]:
        load_network(path)
    else:
        with pytest.raises(RuleFileError):
            load_network(path)


def test_rules_made_on_the_website_find_the_same_here() -> None:
    """web/test/setup.test.ts builds this file through the forms and saves what it finds."""
    path = FIXTURES / "site-setup.json"
    network = load_network(path)
    items, problems = read_content(path, network)
    assert problems == []
    expected = json.loads((FIXTURES / "site-findings.json").read_text(encoding="utf-8"))
    assert [i.id for i in items] == list(expected)
    for i in items:
        place = network.location(i.location)
        assert place
        found = match_item(i.text, i.lang, i.date, i.channel, place, network)
        assert [[f.rule_id, f.quote, f.message] for f in found] == expected[i.id], i.text


def test_one_file_is_enough_for_the_command_line(tmp_path: Path) -> None:
    path = tmp_path / "brandcheck-acme.json"
    path.write_text((FIXTURES / "site-setup.json").read_text(encoding="utf-8"), encoding="utf-8")
    result = CliRunner().invoke(app, ["network", "check", str(path), "--today", "2026-12-01"])
    assert result.exit_code == 0, result.output
    assert "Tone and framing were NOT checked" in result.output
    assert (tmp_path / "brandcheck-acme" / "cases.jsonl").exists()
    again = CliRunner().invoke(app, ["network", "show", str(path), "--today", "2026-12-01"])
    assert again.exit_code == 0, again.output


def test_a_folder_still_needs_a_content_file() -> None:
    folder = Path(__file__).parents[1] / "networks" / "wendelrad"
    result = CliRunner().invoke(app, ["network", "check", str(folder)])
    assert result.exit_code == 2
    assert "--content" in result.output


def test_a_setup_without_texts_says_so(tmp_path: Path) -> None:
    path = tmp_path / "setup.json"
    path.write_text(json.dumps(SETUPS["base"]), encoding="utf-8")
    with pytest.raises(RuleFileError, match="holds no texts"):
        read_content(path, load_network(path))


def test_a_brand_file_without_rules_is_refused() -> None:
    with pytest.raises(RuleFileError, match="no rules"):
        parse_brand("{schema_version: 1, id: a, name: A, version: 1.0.0}")


@pytest.mark.parametrize(
    ("text", "record", "same"),
    [
        ("+44 20 7946 0000", "020 7946 0000", True),
        ("+49 (0)40 66969 101", "040 66969 101", True),
        ("040 66969 102", "040 66969 101", False),
        ("+44 20 7946 0001", "020 7946 0000", False),
    ],
)
def test_phone_numbers_with_and_without_country_code(text: str, record: str, same: bool) -> None:
    assert same_phone(normal_phone(text), normal_phone(record)) is same


def test_an_empty_record_says_nothing(tmp_path: Path) -> None:
    path = tmp_path / "setup.json"
    path.write_text(json.dumps(SETUPS["base"]), encoding="utf-8")
    network = load_network(path)
    text = "Call 040 1234567, write to a@b.example, come to Musterweg 1, 24103 Kiel."
    place = network.locations[0]
    assert match_item(text, "en", date(2026, 10, 1), "social", place, network) == []
