"""Check what a network published in a period, and say how much that tells you."""

from __future__ import annotations

import hashlib
import math
from collections import Counter
from collections.abc import Iterable
from datetime import date
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ValidationError

from .cases import CaseLog, Event, Status, status_of
from .content import Item, RowProblem
from .findings import Finding, JudgementRun
from .franchise import count_words, match_item
from .judge import judge_batch
from .llm import Model
from .network import Location, Network, StatusRule
from .rules import Brand, Lang, RuleFileError

TEXTS_PER_REQUEST = 8


class CaseFinding(Finding):
    case: str
    item: str


class LocationResult(BaseModel):
    id: str
    items: list[Item] = []
    findings: list[CaseFinding] = []


class Run(BaseModel):
    """The saved outcome of one check. What people decide later is in the case log, not here."""

    network: str
    period_from: date
    period_to: date
    rules_fingerprint: str
    judgement: JudgementRun
    locations: list[LocationResult]
    problems: list[RowProblem] = []
    outside_period: int = 0


def check_network(
    network: Network,
    items: list[Item],
    period: tuple[date, date],
    *,
    model: Model | None = None,
    problems: list[RowProblem] | None = None,
) -> Run:
    inside = [i for i in items if period[0] <= i.date <= period[1]]
    judged: dict[str, list[Finding]] = {}
    if model is None:
        run = JudgementRun(status="not_run", note="No model was used.")
    else:
        judged, run = _judge(network, inside, model)
    results = []
    for place in network.locations:
        result = LocationResult(id=place.id, items=[i for i in inside if i.location == place.id])
        for item in result.items:
            found = match_item(item.text, item.lang, item.date, item.channel, place, network)
            found += judged.get(item.id, [])
            result.findings += _with_ids(network.id, item, found)
        results.append(result)
    return Run(
        network=network.id,
        period_from=period[0],
        period_to=period[1],
        rules_fingerprint=network.fingerprint,
        judgement=run,
        locations=results,
        problems=problems or [],
        outside_period=len(items) - len(inside),
    )


def _judge(
    network: Network, items: list[Item], model: Model
) -> tuple[dict[str, list[Finding]], JudgementRun]:
    judged: dict[str, list[Finding]] = {}
    dropped = 0
    for place in network.locations:  # a request never mixes texts of two locations
        groups: dict[Lang, list[Item]] = {}
        for i in items:
            if i.location == place.id and i.channel != "imprint":
                groups.setdefault(i.lang, []).append(i)
        for lang, group in groups.items():
            for n in range(0, len(group), TEXTS_PER_REQUEST):
                part = {i.id: i.text for i in group[n : n + TEXTS_PER_REQUEST]}
                brand: Brand = network.brand_for(place, group[n].date)
                if not brand.judgement(lang):
                    continue
                found, lost = judge_batch(part, brand, lang, model)
                judged |= found
                dropped += lost
    name, day = model.describe()
    return judged, JudgementRun(status=model.kind, model=name, recorded_on=day, dropped=dropped)


def _with_ids(network: str, item: Item, findings: list[Finding]) -> list[CaseFinding]:
    """The same finding in the same text keeps its id, so a decision survives the next run."""
    seen: Counter[tuple[str, str]] = Counter()
    result = []
    for f in sorted(findings, key=lambda f: (f.start, f.end, f.rule_id)):
        key = (f.rule_id, f.quote)
        seen[key] += 1
        parts = [network, item.location, item.id, *key, str(seen[key])]
        case = hashlib.sha256("\n".join(parts).encode()).hexdigest()[:12]
        result.append(CaseFinding(**f.model_dump(), case=case, item=item.id))
    return result


def record_new_cases(run: Run, log: CaseLog, on: date) -> int:
    new = [
        Event(case=f.case, on=on, action="found", by="brandcheck")
        for result in run.locations
        for f in result.findings
        if f.case not in log.events
    ]
    log.add(new)
    return len(new)


# --- What the numbers mean -------------------------------------------------------------------


class Share(BaseModel):
    """Texts with at least one confirmed violation, out of all texts checked."""

    hits: int
    total: int
    low: float
    high: float


def share(hits: int, total: int) -> Share | None:
    """With the 95% Wilson interval, which stays sensible for small numbers."""
    if total == 0:
        return None
    z = 1.96
    p = hits / total
    middle = (p + z * z / (2 * total)) / (1 + z * z / total)
    half = z * math.sqrt(p * (1 - p) / total + z * z / (4 * total * total)) / (1 + z * z / total)
    low = 0.0 if hits == 0 else middle - half
    high = 1.0 if hits == total else middle + half
    return Share(hits=hits, total=total, low=round(low, 3), high=round(high, 3))


LocationStatus = Literal[
    "nothing_checked", "not_enough_data", "none_found", "none_confirmed", "some_found", "frequent"
]
Trend = Literal[
    "fewer", "more", "no_clear_change", "not_enough_data", "rules_changed", "no_earlier_run"
]


def location_status(
    s: Share | None, words: int, rule: StatusRule, to_confirm: int = 0
) -> LocationStatus:
    if s is None:
        return "nothing_checked"
    if s.total < rule.min_items or words < rule.min_words:
        return "not_enough_data"
    if s.hits == 0:
        return "none_confirmed" if to_confirm else "none_found"
    return "frequent" if s.low > rule.frequent_above else "some_found"


def compare(before: Share, now: Share) -> Trend:
    """Newcombe's interval for the difference of two shares. Zero inside means: cannot tell."""
    p, q = now.hits / now.total, before.hits / before.total
    low = p - q - math.sqrt((p - now.low) ** 2 + (before.high - q) ** 2)
    high = p - q + math.sqrt((now.high - p) ** 2 + (q - before.low) ** 2)
    return "more" if low > 0 else "fewer" if high < 0 else "no_clear_change"


class Case(CaseFinding):
    status: Status

    @property
    def counts(self) -> bool:
        """Is this a confirmed violation? "Fixed" still counts, because it was published."""
        return not self.status.needs_confirmation and self.status.state in (
            "open", "accepted", "fixed",
        )  # fmt: skip


class LocationView(BaseModel):
    """Everything one location may see: its own texts, findings and numbers, nothing else."""

    id: str
    name: str
    region: str
    period_from: date
    period_to: date
    judgement: JudgementRun
    items: list[Item]
    words: int
    channels_without_content: list[str]
    share: Share | None
    earlier_share: Share | None
    status: LocationStatus
    trend: Trend
    open_cases: int
    to_confirm: int
    cases: list[Case]


class Overview(BaseModel):
    """For the head office only. Locations are in the order of the network file, not ranked."""

    network: str
    period_from: date
    period_to: date
    today: date
    status_rule: StatusRule
    locations: list[LocationView]
    problems: list[RowProblem]
    outside_period: int


def _cases(result: LocationResult, network: Network, log: CaseLog, today: date) -> list[Case]:
    days = network.settings.answer_within_days
    return [
        Case(
            **f.model_dump(),
            status=status_of(
                log.events.get(f.case, []), f.rule_type == "judgement", f.severity, days, today
            ),
        )
        for f in result.findings
    ]


def _share(result: LocationResult, cases: list[Case]) -> Share | None:
    return share(len({c.item for c in cases if c.counts}), len(result.items))


def location_view(
    network: Network, place: Location, run: Run, earlier: Run | None, log: CaseLog, today: date
) -> LocationView:
    result = next((r for r in run.locations if r.id == place.id), LocationResult(id=place.id))
    cases = _cases(result, network, log, today)
    now = _share(result, cases)
    words = sum(count_words(i.text) for i in result.items)
    to_confirm = sum(c.status.needs_confirmation and c.status.state == "open" for c in cases)
    status = location_status(now, words, network.settings.status, to_confirm)

    before: Share | None = None
    trend: Trend = "no_earlier_run"
    if earlier:
        old = next((r for r in earlier.locations if r.id == place.id), LocationResult(id=place.id))
        before = _share(old, _cases(old, network, log, today))
        old_words = sum(count_words(i.text) for i in old.items)
        thin = ("nothing_checked", "not_enough_data")
        if earlier.rules_fingerprint != run.rules_fingerprint:
            trend = "rules_changed"
        elif (
            now is None
            or before is None
            or status in thin
            or location_status(before, old_words, network.settings.status) in thin
        ):
            trend = "not_enough_data"
        else:
            trend = compare(before, now)
    seen = {i.channel for i in result.items}
    return LocationView(
        id=place.id,
        name=place.name,
        region=place.region,
        period_from=run.period_from,
        period_to=run.period_to,
        judgement=run.judgement,
        items=result.items,
        words=words,
        channels_without_content=[c for c in place.channels if c not in seen],
        share=now,
        earlier_share=before,
        status=status,
        trend=trend,
        open_cases=sum(
            c.status.state in ("open", "accepted") and not c.status.needs_confirmation
            for c in cases
        ),
        to_confirm=to_confirm,
        cases=cases,
    )


def overview(
    network: Network, run: Run, earlier: Run | None, log: CaseLog, today: date
) -> Overview:
    return Overview(
        network=network.name,
        period_from=run.period_from,
        period_to=run.period_to,
        today=today,
        status_rule=network.settings.status,
        locations=[location_view(network, p, run, earlier, log, today) for p in network.locations],
        problems=run.problems,
        outside_period=run.outside_period,
    )


# --- Files -----------------------------------------------------------------------------------


def saved_in(source: Path) -> Path:
    """Runs and decisions live in the network's folder, or next to a single file, named like it."""
    return source if source.is_dir() else source.with_suffix("")


def save_run(run: Run, folder: Path) -> Path:
    target = folder / "runs" / f"{run.period_to.isoformat()}.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    body = run.model_dump_json(indent=1, exclude_defaults=True)
    target.write_text(body + "\n", encoding="utf-8")
    return target


def load_runs(folder: Path) -> list[Run]:
    """All saved runs, oldest first."""
    runs = []
    for path in sorted((folder / "runs").glob("*.json")):
        try:
            runs.append(Run.model_validate_json(path.read_text(encoding="utf-8")))
        except ValidationError as e:
            raise RuleFileError(f"{path} is not a saved run") from e
    return runs


def period_of(items: Iterable[Item]) -> tuple[date, date]:
    days = [i.date for i in items]
    if not days:
        raise RuleFileError("There is no usable content in these files.")
    return min(days), max(days)
