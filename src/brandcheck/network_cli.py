"""brandcheck network ... for a head office with many locations."""

from __future__ import annotations

import asyncio
from datetime import date, datetime
from pathlib import Path
from typing import Annotated, cast, get_args

import typer

from .cases import Action, CaseError, CaseLog, Event, check_action
from .cli_common import Format, Language, fail, live_model
from .content import Item, RowProblem, read_content
from .llm import Model, ModelError, RecordedModel
from .message import draft_message
from .network import Network, load_network
from .network_run import (
    LocationView,
    Overview,
    Run,
    check_network,
    load_runs,
    overview,
    period_of,
    record_new_cases,
    save_run,
    saved_in,
)
from .rules import RuleFileError, data_dir

app = typer.Typer(
    no_args_is_help=True,
    help="Check what many locations publish. SOURCE is a folder with network.yml, or a set-up "
    "file saved on the website. Runs and decisions are saved next to it.",
)

Folder = Annotated[
    Path,
    typer.Argument(metavar="SOURCE", help="Folder with network.yml, or one set-up file."),
]
Today = Annotated[
    datetime | None, typer.Option(formats=["%Y-%m-%d"], help="Default: the current day.")
]
STATUS = {
    "nothing_checked": "nothing checked",
    "not_enough_data": "not enough data",
    "none_found": "no violations found",
    "none_confirmed": "no confirmed violations",
    "some_found": "some violations",
    "frequent": "frequent violations",
}
TREND = {
    "fewer": "fewer than before",
    "more": "more than before",
    "no_clear_change": "no clear change",
    "not_enough_data": "not enough data",
    "rules_changed": "rules changed, not comparable",
    "no_earlier_run": "first run",
}


def _network(folder: Path) -> Network:
    try:
        return load_network(folder)
    except RuleFileError as e:
        raise fail(str(e)) from e


def _day(value: datetime | None) -> date:
    return value.date() if value else date.today()


def _load(folder: Path, today: date) -> tuple[Network, Overview, CaseLog]:
    network = _network(folder)
    saved = saved_in(folder)
    try:
        runs, log = load_runs(saved), CaseLog(saved / "cases.jsonl")
    except RuleFileError as e:
        raise fail(str(e)) from e
    if not runs:
        raise fail(f"No saved run in {folder}. Start with: brandcheck network check {folder}")
    earlier = runs[-2] if len(runs) > 1 else None
    return network, overview(network, runs[-1], earlier, log, today), log


def _location(view: Overview, location: str) -> LocationView:
    found = next((p for p in view.locations if p.id == location), None)
    if not found:
        raise fail(f"Unknown location '{location}'.")
    return found


def _percent(value: float) -> str:
    return f"{value * 100:.0f}%"


def _print_overview(view: Overview) -> None:
    typer.secho(f"{view.network}, {view.period_from} to {view.period_to}", bold=True)
    typer.echo(
        f"{'location':16}{'checked':>17}  {'with a violation':22}{'open':>5}{'?':>4}  status"
    )
    for p in view.locations:
        checked = f"{len(p.items)} texts, {p.words} w"
        share = (
            f"{p.share.hits} of {p.share.total} ({_percent(p.share.low)}-{_percent(p.share.high)})"
            if p.share
            else "-"
        )
        typer.echo(
            f"{p.id:16}{checked:>17}  {share:22}{p.open_cases:>5}{p.to_confirm:>4}"
            f"  {STATUS[p.status]}; {TREND[p.trend]}"
        )
    rule = view.status_rule
    typer.echo(
        f"\nIn brackets: 95% range. ?: found by a model, waiting for a person. "
        f'"Not enough data": under {rule.min_items} texts or {rule.min_words} words. '
        f'"Frequent": the low end of the range is above {_percent(rule.frequent_above)}.'
    )
    judgement = view.locations[0].judgement
    if judgement.status == "not_run":
        typer.echo("Tone and framing were NOT checked. That needs a model: --judge")
    elif judgement.status == "recorded":
        typer.echo(
            f"Tone and framing: saved answers from {judgement.model}, "
            f"{judgement.recorded_on}. Not live."
        )
    if view.outside_period:
        typer.echo(f"{view.outside_period} texts are outside the period and were not checked.")
    for problem in view.problems:
        typer.secho(
            f"{problem.file}, row {problem.row} not checked: {problem.problem}", fg="yellow"
        )


def _run(
    network: Network,
    content: list[Path],
    start: datetime | None,
    end: datetime | None,
    model: Model | None,
) -> Run:
    items: list[Item] = []
    problems: list[RowProblem] = []
    try:
        for path in content:
            more, bad = read_content(path, network)
            known = {i.id for i in items}
            items += [i for i in more if i.id not in known]
            problems += bad + [
                RowProblem(file=path.name, row=0, problem=f"the id {i.id} is in another file too")
                for i in more
                if i.id in known
            ]
        first, last = period_of(items)
        period = (start.date() if start else first, end.date() if end else last)
        return check_network(network, items, period, model=model, problems=problems)
    except (RuleFileError, ModelError) as e:
        raise fail(str(e)) from e


@app.command()
def check(
    folder: Folder,
    content: Annotated[
        list[Path] | None,
        typer.Option("--content", "-c", help="CSV or JSONL file. Default: texts in the set-up."),
    ] = None,
    start: Annotated[datetime | None, typer.Option("--from", formats=["%Y-%m-%d"])] = None,
    end: Annotated[datetime | None, typer.Option("--to", formats=["%Y-%m-%d"])] = None,
    judge: Annotated[bool, typer.Option("--judge", help="Also check tone with a model.")] = False,
    today: Today = None,
    format: Annotated[Format, typer.Option(help="text or json.")] = Format.text,
) -> None:
    """Check one period, save the run and compare it with the one before."""
    network = _network(folder)
    if not content and folder.suffix != ".json":
        raise fail("Say which texts to check, for example: --content november.csv")
    model = live_model(required=True) if judge else None
    run = _run(network, content or [folder], start, end, model)
    save_run(run, saved_in(folder))
    try:
        record_new_cases(run, CaseLog(saved_in(folder) / "cases.jsonl"), _day(today))
    except RuleFileError as e:
        raise fail(str(e)) from e
    show(folder, None, today, format)


@app.command()
def show(
    folder: Folder,
    location: Annotated[str | None, typer.Option(help="Only this location's own data.")] = None,
    today: Today = None,
    format: Annotated[Format, typer.Option(help="text or json.")] = Format.text,
) -> None:
    """Show the last run with today's decisions and deadlines."""
    _, view, _ = _load(folder, _day(today))
    if location is None:
        if format is Format.json:
            typer.echo(view.model_dump_json(indent=2))
        else:
            _print_overview(view)
        return
    place = _location(view, location)
    if format is Format.json:
        typer.echo(place.model_dump_json(indent=2))
        return
    _print_location(place)


def _print_location(place: LocationView) -> None:
    typer.secho(f"{place.name}, {place.period_from} to {place.period_to}", bold=True)
    typer.echo(f"{len(place.items)} texts checked. {STATUS[place.status].capitalize()}.")
    if place.channels_without_content:
        typer.echo(f"Nothing to check from: {', '.join(place.channels_without_content)}")
    items = {i.id: i for i in place.items}
    for case in place.cases:
        s, item = case.status, items[case.item]
        state = "to confirm" if s.needs_confirmation and s.state == "open" else s.state
        typer.secho(f"\n{case.case} {state}", bold=True, nl=False)
        typer.echo(f"  {case.severity} [{case.rule_id}] {item.date} {item.channel} {item.url}")
        typer.echo(f"  {case.quote!r}: {case.message}" if case.quote else f"  {case.message}")
        if s.answer_by:
            typer.echo(f"  answer by {s.answer_by}" + ", overdue" * s.overdue)
        for e in s.history:
            until = f" until {e.until}" if e.until else ""
            typer.echo(f"  {e.on} {e.action}{until} by {e.by}" + (f": {e.reason}" * bool(e.reason)))


@app.command()
def decide(
    folder: Folder,
    case: Annotated[str, typer.Argument(help="Id of the finding, see: network show --location")],
    action: Annotated[
        str, typer.Argument(help="confirm, accept, dispute, fix, waive, withdraw or reopen.")
    ],
    by: Annotated[str, typer.Option(help="Name of the person who decides.")],
    reason: Annotated[str, typer.Option()] = "",
    until: Annotated[datetime | None, typer.Option(formats=["%Y-%m-%d"])] = None,
    today: Today = None,
) -> None:
    """Record a person's decision about one finding. The history is never rewritten."""
    if action not in get_args(Action):
        raise fail(f"Unknown action '{action}'.")
    _, view, log = _load(folder, _day(today))
    event = Event(
        case=case,
        on=_day(today),
        action=cast(Action, action),
        by=by,
        reason=reason,
        until=until.date() if until else None,
    )
    found = next((c for p in view.locations for c in p.cases if c.case == case), None)
    if not found:
        raise fail(f"The last run has no finding {case}.")
    try:
        check_action(found.status, event)
    except CaseError as e:
        raise fail(str(e)) from e
    log.add([event])
    typer.echo(f"{case}: {action} by {by}")


@app.command()
def message(
    folder: Folder,
    location: str,
    lang: Annotated[Language, typer.Option(help="Default: the location's language.")] = (
        Language.auto
    ),
    today: Today = None,
) -> None:
    """Draft a message to a location. It is printed, never sent."""
    network, view, _ = _load(folder, _day(today))
    place = network.location(location)
    if place is None:
        raise fail(f"Unknown location '{location}'.")
    language = "de" if lang is Language.de else "en" if lang is Language.en else place.lang
    typer.echo(draft_message(network, _location(view, location), language))


@app.command()
def fetch(
    folder: Folder,
    out: Annotated[Path, typer.Option("--out", "-o", help="New .jsonl file for `check`.")],
    today: Today = None,
) -> None:
    """Read the web pages listed for each location. No social networks, robots.txt is respected."""
    if out.exists():
        raise fail(f"{out} already exists.")
    if out.suffix != ".jsonl":
        raise fail("The output file has to end in .jsonl")
    network = _network(folder)
    try:
        from .pages import PageReader, read_pages
    except ImportError as e:
        raise fail("Reading pages needs the packages of the extra 'web'.") from e
    items, problems = asyncio.run(read_pages(network, _day(today), PageReader()))
    out.write_text("".join(i.model_dump_json() + "\n" for i in items), encoding="utf-8")
    typer.echo(f"{len(items)} pages saved to {out}.")
    for place, url, reason in problems:
        typer.secho(f"not read, {place}: {url}: {reason}", fg="yellow")


@app.command()
def demo() -> None:
    """Two months of a fictional network. Needs no key and saves nothing."""
    typer.secho("DEMO: fictional network, synthetic texts, saved model answers.\n", bold=True)
    folder = data_dir() / "networks" / "wendelrad"
    network = _network(folder)
    model = RecordedModel(data_dir() / "evals" / "network_recordings.json")
    runs = [
        _run(network, [folder / "content" / f"{month}.csv"], None, None, model)
        for month in ("2026-10", "2026-11")
    ]
    log, today = CaseLog(None), date(2026, 11, 30)
    for run in runs:
        record_new_cases(run, log, run.period_to)
    _print_overview(overview(network, runs[1], runs[0], log, today))
    typer.echo(
        f"\nTo record decisions, copy {folder.parent} and the brands folder next to it, then"
    )
    typer.echo("run `brandcheck network check` on the copy.")
