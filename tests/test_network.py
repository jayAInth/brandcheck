"""The network file, the rules that depend on a location, and what the numbers mean."""

import shutil
from datetime import date
from pathlib import Path
from typing import Any

import pytest
import yaml

from brandcheck.content import parse_content
from brandcheck.franchise import match_item, normal_phone, to_cents
from brandcheck.network import Network, load_network
from brandcheck.network_run import Share, compare, location_status, share
from brandcheck.rules import RuleFileError

ROOT = Path(__file__).parents[1]
FOLDER = ROOT / "networks" / "wendelrad"
NOVEMBER = date(2026, 11, 10)


@pytest.fixture(scope="module")
def network() -> Network:
    return load_network(FOLDER)


def edited(tmp_path: Path, change: Any) -> Path:
    """A copy of the demo network with one thing changed."""
    data = yaml.safe_load((FOLDER / "network.yml").read_text(encoding="utf-8"))
    shutil.copy(ROOT / "brands" / "wendelrad.yml", tmp_path / "brand.yml")
    data["brand"] = "brand.yml"
    change(data)
    (tmp_path / "network.yml").write_text(yaml.safe_dump(data, allow_unicode=True), "utf-8")
    return tmp_path


def adjust(rule: str, target: dict[str, str] | None = None, **settings: Any) -> dict[str, Any]:
    change = {"rule": rule, "set": settings, "reason": "x", "approved_by": "M. Muster"}
    return {"for": target or {"location": "kiel"}, "adjust": [change]}


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (adjust("hype-words", severity="warning"), "loosens hype-words (severity)"),
        (adjust("hype-words", off=True), "loosens hype-words (off)"),
        (adjust("hype-words", allow_in=["revolutionärer Umbau"]), "loosens hype-words (allow_in)"),
        (adjust("trial-note-de", any_of=["Egal."]), "loosens trial-note-de (any_of)"),
        (adjust("hype-words", max=3), "has no setting max"),
        (adjust("nothing", max=3), "the brand has no rule nothing"),
        (adjust("offer-list", off=True), "the brand has no rule offer-list"),
        (adjust("short-sentences", {"region": "moon"}, max_words=9), "unknown region moon"),
        (adjust("one-exclamation-mark", {"region": "weser-ems"}, max=2), "is used twice"),
        ({"for": {"region": "coast", "location": "kiel"}}, "either a region or a location"),
    ],
)
def test_local_changes_that_are_refused(
    tmp_path: Path, change: dict[str, Any], message: str
) -> None:
    folder = edited(tmp_path, lambda d: d["changes"].append(change))
    with pytest.raises(RuleFileError) as error:
        load_network(folder)
    assert message in str(error.value)


@pytest.mark.parametrize(
    "change",
    [
        adjust("short-sentences", max_words=30),  # adjustable
        adjust("hype-words", severity="error"),  # no change at all
        adjust("say-lastenrad", severity="error"),  # stricter
        adjust("trial-note-de", any_of=["Danach monatlich kündbar."]),  # fewer ways out
    ],
)
def test_local_changes_that_are_allowed(tmp_path: Path, change: dict[str, Any]) -> None:
    load_network(edited(tmp_path, lambda d: d["changes"].append(change)))


def test_a_local_rule_cannot_replace_a_head_office_rule(tmp_path: Path) -> None:
    rule = {"id": "hype-words", "type": "banned_terms", "why": "x", "terms": [{"term": "y"}]}
    change = {"for": {"location": "kiel"}, "add": [rule]}
    with pytest.raises(RuleFileError, match="belongs to the head office"):
        load_network(edited(tmp_path, lambda d: d["changes"].append(change)))


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda d: d["locations"].append(d["locations"][0]), "location husum is used twice"),
        (lambda d: d["offers"][0].update(valid_to="2025-01-01"), "valid_to is before"),
        (lambda d: d["offers"][0].update(prices=[-1]), "above 0"),
        (lambda d: d["offers"][0].update(only_for={"regions": ["moon"]}), "location moon"),
        (lambda d: d["locations"][0].update(channels=["radio"]), "unknown channel radio"),
        (lambda d: d["rules"][0].update(id="say-du"), "rule say-du is used twice"),
        (lambda d: d.pop("brand"), "path of a brand file"),
    ],
)
def test_a_broken_network_file_says_what_is_wrong(
    tmp_path: Path, change: Any, message: str
) -> None:
    with pytest.raises(RuleFileError, match=message):
        load_network(edited(tmp_path, change))


def test_an_exception_ends_on_its_date_and_stays_local(network: Network) -> None:
    def found(place_id: str, on: date) -> list[str]:
        place = network.location(place_id)
        assert place
        return [f.quote for f in match_item("Da! Los! Ja!", "de", on, "social", place, network)]

    assert found("bremen", date(2026, 12, 31)) == []
    assert found("bremen", date(2027, 1, 1)) == ["!"]
    assert found("kiel", NOVEMBER) == ["!"]


def hits(network: Network, text: str, place: str = "kiel", **where: Any) -> list[tuple[str, str]]:
    location = network.location(place)
    assert location
    values = {"lang": "de", "on": NOVEMBER, "channel": "website"} | where
    found = match_item(text, place=location, network=network, **values)
    return [(f.quote, f.message) for f in found if f.rule_type in OWN]


OWN = {"offers", "contact", "required_details"}


@pytest.mark.parametrize(
    ("text", "quotes"),
    [
        ("Das Monatsabo kostet 89 Euro.", []),
        ("Das Monatsabo kostet 89,00 €.", []),
        ("Das Monatsabo kostet €89.", []),
        ("Das Monatsabo kostet 89,- Euro.", []),
        ("Das Monatsabo kostet 8,90 Euro.", ["8,90 Euro"]),
        ("Das Monatsabo kostet 1.089 Euro.", ["1.089 Euro"]),
        ("Die Fähre kostet 12 Euro.", []),
        ("Das Rad kostet 12 Euro.", ["12 Euro"]),
        ("Die Herbstaktion läuft: 59 Euro.", ["Herbstaktion"]),
        ("Winterwochen: 15 % Rabatt.", []),
        ("Winterwochen: 20% Rabatt.", ["20%"]),
        ("Winterwochen: 20 Prozent Nachlass.", ["20 Prozent"]),
        ("Der Akku ist zu 80 % voll.", []),
        ("Hafentarif: 7 Euro.", []),
    ],
)
def test_offers(network: Network, text: str, quotes: list[str]) -> None:
    assert [q for q, _ in hits(network, text)] == quotes


def test_an_offer_depends_on_the_day_and_the_region(network: Network) -> None:
    text = "Herbstaktion: 59 Euro."
    assert hits(network, text, on=date(2026, 10, 31)) == []
    assert "ended on 2026-10-31" in hits(network, text, on=date(2026, 11, 1))[0][1]
    assert "starts on 2026-09-15" in hits(network, text, on=date(2026, 9, 1))[0][1]
    assert "not released" in hits(network, "Hafentarif: 7 Euro.", "bremen")[0][1]


@pytest.mark.parametrize(
    ("text", "quotes"),
    [
        ("Ruf an: 040 66969 103", []),
        ("Ruf an: +49 (0)40 / 66969-103", []),
        ("Ruf an: 0049 40 66969103", []),
        ("Zentrale: 040 66969 100", []),
        ("Ruf an: 040 66969 104", ["040 66969 104"]),
        ("Vom 01-05-2026 bis 10 Uhr, Modell A0123456789", []),
        ("Schreib an KIEL@wendelrad.example.", []),
        ("Schreib an kiel@anders.example.", ["kiel@anders.example"]),
        ("Beispielufer 21, 24103 Kiel", []),
        ("Beispielufer 12, 24103 Kiel", ["Beispielufer 12"]),
        ("Beispielufer 21, 24104 Kiel", ["24104 Kiel"]),
        ("Von Kiel nach 24937 Flensburg", []),
    ],
)
def test_contact_details(network: Network, text: str, quotes: list[str]) -> None:
    assert [q for q, _ in hits(network, text)] == quotes


def test_missing_details_only_matter_in_the_imprint(network: Network) -> None:
    text = "Beispielufer 21, 24103 Kiel"
    assert hits(network, text) == []
    assert hits(network, text, channel="imprint") == [("", "Missing: legal name, phone, email.")]


def test_one_finding_for_one_misspelled_name(network: Network) -> None:
    place = network.location("kiel")
    assert place
    found = match_item("Bei wendelrad kiel.", "de", NOVEMBER, "social", place, network)
    assert [(f.rule_id, f.quote) for f in found] == [("location-name", "wendelrad kiel")]


def test_numbers() -> None:
    assert [to_cents(n) for n in ("89", "89,5", "1.299,00", "1,299.00", "1.299")] == [
        8900, 8950, 129900, 129900, 129900,
    ]  # fmt: skip
    assert normal_phone("+49 (0)40 1") == normal_phone("0049 40 1") == normal_phone("040-1")


# --- Content files ---------------------------------------------------------------------------


def test_a_german_excel_file_and_its_problems(network: Network) -> None:
    raw = (
        "id;location;channel;date;text\r\n"
        'a;kiel;social;03.11.2026;"Zeile eins;\r\nzwei"\r\n'
        "b;atlantis;social;2026-11-03;x\r\n"
        "c;kiel;radio;2026-11-03;x\r\n"
        "d;kiel;social;31.02.2026;x\r\n"
        "e;kiel;social;2026-11-03;\r\n"
        "a;kiel;social;2026-11-03;noch einmal\r\n"
    )
    items, problems = parse_content(raw, "x.csv", network)
    assert [(i.date, i.text) for i in items] == [(date(2026, 11, 3), "Zeile eins;\r\nzwei")]
    assert [p.problem for p in problems] == [
        "unknown location atlantis",
        "unknown channel radio",
        "not a date: 31.02.2026",
        "empty: text",
        "the id a was already used",
    ]


def test_jsonl_and_unusable_files(network: Network) -> None:
    line = '{"location": "kiel", "channel": "social", "date": "2026-11-03", "text": "Hallo du"}'
    items, problems = parse_content(f"{line}\n\nnot json\n[]\n", "x.jsonl", network)
    assert len(items) == 1
    assert items[0].lang == "de"
    assert [(p.row, p.problem) for p in problems] == [
        (3, "not a JSON object"),
        (4, "not a JSON object"),
    ]
    with pytest.raises(RuleFileError, match="missing: channel, date"):
        parse_content("location,text\nkiel,x\n", "x.csv", network)


# --- What the numbers mean -------------------------------------------------------------------


def of(hits: int, total: int) -> Share:
    result = share(hits, total)
    assert result
    return result


def test_the_range_is_wide_for_little_content() -> None:
    assert share(0, 0) is None
    assert (of(0, 5).low, of(5, 5).high) == (0, 1)
    assert of(0, 5).high > 0.4
    assert of(0, 200).high < 0.02
    assert (of(1, 10).low, of(1, 10).high) == (0.018, 0.404)  # published Wilson values


def test_status(network: Network) -> None:
    rule = network.settings.status
    assert location_status(None, 0, rule) == "nothing_checked"
    assert location_status(of(0, 4), 500, rule) == "not_enough_data"
    assert location_status(of(4, 4), 500, rule) == "not_enough_data"
    assert location_status(of(0, 10), 10, rule) == "not_enough_data"
    assert location_status(of(0, 10), 500, rule) == "none_found"
    assert location_status(of(2, 10), 500, rule) == "some_found"
    assert location_status(of(6, 10), 500, rule) == "frequent"
    # Ten hits in a hundred texts is not worse than six in ten.
    assert location_status(of(10, 100), 5000, rule) == "some_found"


def test_trend_says_when_it_cannot_tell() -> None:
    assert compare(of(3, 10), of(1, 10)) == "no_clear_change"
    assert compare(of(9, 12), of(1, 12)) == "fewer"
    assert compare(of(1, 12), of(9, 12)) == "more"
    assert compare(of(30, 100), of(10, 100)) == "fewer"
