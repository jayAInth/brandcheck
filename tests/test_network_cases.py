"""Decisions about findings, who may see what, messages and the interfaces."""

import json
import shutil
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from typer.testing import CliRunner

from brandcheck.api import create_app
from brandcheck.cases import Action, CaseError, CaseLog, Event, check_action, status_of
from brandcheck.cli import app
from brandcheck.content import read_content
from brandcheck.judge import judge_batch
from brandcheck.mcp_server import create_server
from brandcheck.message import draft_message, in_german
from brandcheck.network import Deadlines, load_network
from brandcheck.network_run import (
    LocationView,
    Overview,
    check_network,
    location_view,
    overview,
    record_new_cases,
)
from brandcheck.rules import Brand, RuleFileError
from brandcheck.service import NetworkService, Service

FOLDER = Path(__file__).parents[1] / "networks" / "wendelrad"
DAY = date(2026, 11, 30)
runner = CliRunner()


def event(action: Action, days: int = 1, **more: Any) -> Event:
    values: dict[str, Any] = {"case": "c", "by": "Kim", "on": DAY + timedelta(days=days)}
    if action in ("dispute", "waive", "withdraw", "reopen"):
        values["reason"] = "because"
    if action == "waive":
        values["until"] = DAY + timedelta(days=60)
    return Event(action=action, **values | more)


FOUND = Event(case="c", on=DAY, action="found", by="brandcheck")


def status(*events: Event, model: bool = False, after: int = 1) -> Any:
    today = DAY + timedelta(days=after)
    return status_of([FOUND, *events], model, "error", Deadlines(), today)


def test_a_new_finding_is_open_with_a_deadline() -> None:
    s = status()
    assert (s.state, s.answer_by, s.overdue) == ("open", DAY + timedelta(days=14), False)
    assert not status(after=14).overdue
    assert status(after=15).overdue


def test_a_dispute_stops_the_clock_and_a_rejected_one_restarts_it() -> None:
    disputed = status(event("dispute", 10), after=40)
    assert (disputed.state, disputed.answer_by, disputed.overdue) == ("disputed", None, False)
    reopened = status(event("dispute", 10), event("reopen", 20), after=30)
    assert (reopened.state, reopened.answer_by) == ("open", DAY + timedelta(days=34))
    assert [e.action for e in reopened.history] == ["found", "dispute", "reopen"]


def test_a_waiver_ends_by_itself() -> None:
    assert status(event("waive"), after=60).state == "waived"
    ended = status(event("waive"), after=61)
    assert (ended.state, ended.overdue) == ("open", False)
    assert ended.answer_by == DAY + timedelta(days=74)


def test_a_model_finding_waits_for_a_person() -> None:
    s = status(model=True, after=100)
    assert (s.needs_confirmation, s.answer_by, s.overdue) == (True, None, False)
    with pytest.raises(CaseError, match="First confirm"):
        check_action(s, event("accept"))
    check_action(s, event("withdraw"))
    confirmed = status(event("confirm", 5), model=True, after=6)
    assert not confirmed.needs_confirmation
    assert confirmed.answer_by == DAY + timedelta(days=19)


@pytest.mark.parametrize(
    ("before", "action", "message"),
    [
        ([], event("accept", by=" "), "Say who"),
        ([], event("dispute", reason=" "), "give a reason"),
        ([], event("waive", until=None), "needs an end date"),
        ([], event("waive", until=DAY), "in the future"),
        ([], event("accept", until=DAY), "needs an end date"),
        ([], event("reopen"), "is open"),
        ([], event("confirm"), "needs no confirmation"),
        ([event("fix")], event("dispute", 2), "is fixed"),
        ([event("dispute")], event("accept", 2), "is disputed"),
        ([], event("found"), "Only a check"),
    ],
)
def test_actions_that_are_refused(before: list[Event], action: Event, message: str) -> None:
    with pytest.raises(CaseError, match=message):
        check_action(status(*before), action)


def test_the_log_only_grows(tmp_path: Path) -> None:
    path = tmp_path / "cases.jsonl"
    CaseLog(path).add([FOUND])
    first = path.read_text()
    CaseLog(path).add([event("fix")])
    assert path.read_text().startswith(first)
    assert [e.action for e in CaseLog(path).events["c"]] == ["found", "fix"]
    path.write_text("nonsense\n")
    with pytest.raises(RuleFileError, match="line 1"):
        CaseLog(path)


# --- A whole run -----------------------------------------------------------------------------


@pytest.fixture
def folder(tmp_path: Path) -> Path:
    """A copy with both months checked by the command line."""
    target = tmp_path / "networks" / "wendelrad"
    shutil.copytree(FOLDER, target)
    shutil.copytree(FOLDER.parents[1] / "brands", tmp_path / "brands")
    for month, day in (("2026-10", "2026-10-31"), ("2026-11", "2026-11-30")):
        content = str(target / "content" / f"{month}.csv")
        args = ["network", "check", str(target), "-c", content, "--today", day]
        result = runner.invoke(app, args)
        assert result.exit_code == 0, result.output
    return target


def place(view: Overview, name: str) -> LocationView:
    return next(p for p in view.locations if p.id == name)


def test_nothing_checked_is_not_nothing_found(folder: Path) -> None:
    view = NetworkService(folder).overview(DAY)
    assert place(view, "husum").status == "none_found"
    assert place(view, "wilhelmshaven").status == "nothing_checked"
    assert place(view, "wilhelmshaven").share is None
    emden = place(view, "emden")
    assert emden.status == "not_enough_data"
    assert emden.open_cases == 1  # still shown, only no conclusion about the location
    assert emden.trend == "not_enough_data"
    assert place(view, "flensburg").trend == "fewer"
    shown = runner.invoke(app, ["network", "show", str(folder), "--today", "2026-11-30"])
    assert "nothing checked" in shown.output
    assert "NOT checked" in shown.output  # tone, because no model was used


def test_a_repeated_check_keeps_ids_and_decisions(folder: Path) -> None:
    service = NetworkService(folder)
    case = place(service.overview(DAY), "emden").cases[0].case
    service.decide("emden", event("dispute", case=case))
    lines = (folder / "cases.jsonl").read_text().count("\n")
    content = str(folder / "content" / "2026-11.csv")
    args = ["network", "check", str(folder), "-c", content, "--today", "2026-12-02"]
    assert runner.invoke(app, args).exit_code == 0
    assert (folder / "cases.jsonl").read_text().count("\n") == lines
    again = place(service.overview(DAY), "emden").cases[0]
    assert (again.case, again.status.state) == (case, "disputed")


def test_only_confirmed_violations_count(folder: Path) -> None:
    service = NetworkService(folder)

    def hits() -> int:
        found = place(service.overview(DAY + timedelta(days=9)), "emden").share
        assert found
        return found.hits

    case = place(service.overview(DAY), "emden").cases[0].case
    assert hits() == 1
    service.decide("emden", event("dispute", case=case))
    assert hits() == 0
    service.decide("emden", event("reopen", 2, case=case))
    assert hits() == 1
    service.decide("emden", event("fix", 3, case=case))
    assert hits() == 1  # it was published, repairing it does not change the past
    service.decide("emden", event("reopen", 4, case=case))
    service.decide("emden", event("waive", 5, case=case))
    assert hits() == 0


def test_changed_rules_make_two_runs_incomparable(folder: Path) -> None:
    path = folder / "network.yml"
    path.write_text(path.read_text("utf-8").replace("set: {max: 3}", "set: {max: 4}"), "utf-8")
    content = str(folder / "content" / "2026-11.csv")
    args = ["network", "check", str(folder), "-c", content, "--today", "2026-11-30"]
    assert runner.invoke(app, args).exit_code == 0
    view = NetworkService(folder).overview(DAY)
    assert place(view, "flensburg").trend == "rules_changed"


def test_a_location_sees_only_itself(folder: Path) -> None:
    """Nothing about any other location may appear, in any form."""
    service = NetworkService(folder)
    client = TestClient(create_app(Service(), service))
    network = service.network
    everything = service.overview(DAY)
    for mine in network.locations:
        base = f"/network/locations/{mine.id}"
        answer = client.get(base).text + client.get(f"{base}/message").text
        answer += runner.invoke(app, ["network", "show", str(folder), "--location", mine.id]).output
        own_texts = {i.text for i in place(everything, mine.id).items}
        for other in network.locations:
            if other.id == mine.id:
                continue
            secrets = [other.name, other.legal_name, other.street, *other.phones, *other.emails]
            secrets += [f'"{other.id}"', f"{other.id}-1"]
            view = place(everything, other.id)
            secrets += [
                json.dumps(i.text, ensure_ascii=False)
                for i in view.items
                if i.text not in own_texts
            ]
            secrets += [c.case for c in view.cases]
            assert [s for s in secrets if s in answer] == []


def test_a_finding_is_only_reachable_through_its_own_location(folder: Path) -> None:
    service = NetworkService(folder)
    client = TestClient(create_app(Service(), service))
    case = place(service.overview(DAY), "emden").cases[0].case
    body = {"action": "accept", "by": "Kim"}
    assert client.post(f"/network/locations/kiel/findings/{case}", json=body).status_code == 404
    assert client.get("/network/locations/atlantis").status_code == 404
    path = f"/network/locations/emden/findings/{case}"
    assert client.post(path, json={"action": "dispute", "by": "Kim"}).status_code == 409
    assert client.post(path, json=body).json()["status"]["state"] == "accepted"
    assert client.post(path, json={"action": "found", "by": "Kim"}).status_code == 422
    assert len(client.get("/network").json()["locations"]) == 12


def test_the_api_without_a_network_has_no_network_routes() -> None:
    assert TestClient(create_app(Service())).get("/network").status_code == 404


def test_the_model_never_gets_two_locations_in_one_request(scripted: Any) -> None:
    network = load_network(FOLDER)
    items, _ = read_content(FOLDER / "content" / "2026-11.csv", network)
    model = scripted(*[{"findings": []}] * 40)
    run = check_network(network, items, (date(2026, 11, 1), DAY), model=model)
    assert run.judgement.status == "live"
    for _, asked in model.asked:
        assert len({p.id for p in network.locations if f"text_id: {p.id}-" in asked}) == 1
        assert asked.count("text_id: ") <= 8


def test_a_batch_answer_is_checked_against_its_own_text(scripted: Any, wendelrad: Brand) -> None:
    def raw(text_id: str, quote: str) -> dict[str, str]:
        base = {"rule_id": "no-shaming", "explanation": "x", "confidence": "high"}
        return base | {"text_id": text_id, "quote": quote}

    model = scripted({"findings": [raw("a", "Eins"), raw("b", "Eins"), raw("z", "Eins")]})
    found, dropped = judge_batch({"a": "Eins.", "b": "Zwei."}, wendelrad, "de", model)
    assert [f.quote for f in found["a"]] == ["Eins"]
    assert found["b"] == []
    assert dropped == 2


def test_a_message_has_only_what_is_confirmed_and_open(scripted: Any) -> None:
    network = load_network(FOLDER)
    items, _ = read_content(FOLDER / "content" / "2026-11.csv", network)
    luebeck = [i for i in items if i.location == "luebeck"]
    joke = next(i for i in luebeck if "Peinlich" in i.text)
    answer = {"text_id": joke.id, "rule_id": "no-shaming", "quote": "Peinlich, oder?"}
    model = scripted({"findings": [answer | {"explanation": "Spott.", "confidence": "high"}]})
    run = check_network(network, luebeck, (date(2026, 11, 1), DAY), model=model)
    log = CaseLog(None)
    record_new_cases(run, log, DAY)
    target = network.location("luebeck")
    assert target

    def draft(lang: Any = "de") -> str:
        return draft_message(network, location_view(network, target, run, None, log, DAY), lang)

    view = overview(network, run, None, log, DAY)
    assert place(view, "luebeck").to_confirm == 1
    assert place(view, "luebeck").status == "none_confirmed"
    assert "Peinlich" not in draft()
    log.add([event("confirm", 0, case=place(view, "luebeck").cases[0].case)])
    text = draft()
    assert "„Peinlich, oder?“ im Text vom 01.11.2026 (Social Media)" in text
    assert "Antwort bis: 14.12.2026" in text
    assert "Viele unserer Kunden haben auch ein Auto" in text
    assert "widersprechen" in text
    assert "Please answer by 2026-12-14" in draft("en")


def test_command_line_decisions(folder: Path) -> None:
    case = place(NetworkService(folder).overview(DAY), "emden").cases[0].case

    def decide(*args: str) -> Any:
        base = ["network", "decide", str(folder), case, *args, "--today", "2026-12-01"]
        return runner.invoke(app, base)

    refused = decide("dispute", "--by", "Kim")
    assert refused.exit_code == 2
    assert "give a reason" in refused.stderr
    assert decide("explode", "--by", "Kim").exit_code == 2
    assert decide("dispute", "--by", "Kim", "--reason", "Quote of a guest").exit_code == 0
    shown = runner.invoke(app, ["network", "show", str(folder), "--location", "emden"])
    assert "2026-12-01 dispute by Kim: Quote of a guest" in shown.output


def test_demo_saves_nothing_and_is_labelled() -> None:
    before = sorted(FOLDER.rglob("*"))
    result = runner.invoke(app, ["network", "demo"])
    assert result.exit_code == 0, result.output
    assert "DEMO" in result.output
    assert "Not live." in result.output
    assert sorted(FOLDER.rglob("*")) == before


def test_mcp_checks_a_draft_for_one_location() -> None:
    import asyncio

    from mcp import Client

    async def talk() -> None:
        async with Client(create_server(Service(), NetworkService(FOLDER))) as client:
            args = {"text": "Herbstaktion: 59 Euro.", "location": "kiel", "channel": "social"}
            for day, quotes in (("2026-10-20", []), ("2026-11-20", ["Herbstaktion"])):
                result = await client.call_tool("check_location_draft", args | {"publish_on": day})
                assert result.structured_content is not None
                assert [f["quote"] for f in result.structured_content["findings"]] == quotes
                assert "Tone was not checked" in result.structured_content["note"]

    asyncio.run(talk())


def test_every_code_message_exists_in_german() -> None:
    root = Path(__file__).parents[1]
    messages = {
        row[3]
        for sample in json.loads((root / "fixtures" / "parity.json").read_text("utf-8"))
        for rows in sample["findings"].values()
        for row in rows
    }
    network = load_network(FOLDER)
    for month in ("2026-10", "2026-11"):
        items, _ = read_content(FOLDER / "content" / f"{month}.csv", network)
        run = check_network(network, items, (date(2026, 1, 1), DAY))
        messages |= {f.message for p in run.locations for f in p.findings}
    assert len(messages) > 20
    assert [m for m in messages if in_german(m) == m] == []
    old = '59 Euro is not on the current offer list. The offer "Herbst" ended on 2026-10-31.'
    assert in_german(old) == (
        "59 Euro steht nicht in der aktuellen Angebotsliste. "
        "Das Angebot „Herbst“ endete am 31.10.2026."
    )
