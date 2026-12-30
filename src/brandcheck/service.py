"""What the HTTP API and the MCP server have in common."""

from __future__ import annotations

import os
from datetime import date
from pathlib import Path

from .cases import CaseLog, Event, check_action
from .checker import check
from .edits import Suggestion, suggest
from .findings import Finding, Report
from .franchise import match_item
from .llm import LiveModel, Model, Settings
from .matcher import detect_language
from .network import Network, load_network
from .network_run import Case, LocationView, Overview, load_runs, overview, saved_in
from .rules import Brand, Lang, RuleFileError, bundled_brands, load_brand

MAX_TEXT = 20_000


class Service:
    """Holds the rule files once. Callers name a brand, they never pass a file path."""

    def __init__(self, brands: dict[str, Brand] | None = None, model: Model | None = None) -> None:
        self.brands = brands if brands is not None else {b.id: b for b in _load_all()}
        self.model = model

    @classmethod
    def from_env(cls) -> Service:
        settings = Settings.from_env()
        return cls(model=LiveModel(settings) if settings else None)

    def brand(self, brand_id: str) -> Brand:
        if brand_id not in self.brands:
            raise KeyError(f"Unknown brand '{brand_id}'. Known: {', '.join(self.brands)}")
        return self.brands[brand_id]

    def check(self, text: str, brand_id: str, lang: Lang | None, judge: bool) -> Report:
        return check(text, self.brand(brand_id), lang=lang, model=self.model if judge else None)

    def suggest(
        self, text: str, brand_id: str, lang: Lang | None
    ) -> tuple[Report, list[Suggestion]]:
        report = self.check(text, brand_id, lang, judge=True)
        found = suggest(text, report.findings, self.brand(brand_id), report.lang, self.model)
        return report, found


class NetworkService:
    """One network folder. Reads it on every call, so that a new run shows up without a restart."""

    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.network: Network = load_network(folder)

    @classmethod
    def from_env(cls) -> NetworkService | None:
        folder = os.environ.get("BRANDCHECK_NETWORK")
        return cls(Path(folder)) if folder else None

    def overview(self, today: date) -> Overview:
        runs = load_runs(saved_in(self.folder))
        if not runs:
            raise RuleFileError("There is no saved run. Start with: brandcheck network check")
        earlier = runs[-2] if len(runs) > 1 else None
        log = CaseLog(saved_in(self.folder) / "cases.jsonl")
        return overview(self.network, runs[-1], earlier, log, today)

    def location(self, location_id: str, today: date) -> LocationView:
        """Only this location's data."""
        for place in self.overview(today).locations:
            if place.id == location_id:
                return place
        raise KeyError(f"Unknown location '{location_id}'.")

    def decide(self, location_id: str, event: Event) -> Case:
        """A case is only found through its own location."""

        def find() -> Case:
            for case in self.location(location_id, event.on).cases:
                if case.case == event.case:
                    return case
            raise KeyError(f"This location has no finding '{event.case}'.")

        check_action(find().status, event)
        CaseLog(saved_in(self.folder) / "cases.jsonl").add([event])
        return find()

    def check_draft(self, text: str, location_id: str, channel: str, on: date) -> list[Finding]:
        """Code rules only, for a text that is not published yet."""
        place = self.network.location(location_id)
        if place is None:
            raise KeyError(f"Unknown location '{location_id}'.")
        if channel not in self.network.channels:
            raise KeyError(f"Unknown channel. Known: {', '.join(self.network.channels)}")
        return match_item(text, detect_language(text), on, channel, place, self.network)


def _load_all() -> list[Brand]:
    """Every rule file in BRANDCHECK_BRANDS, or the bundled examples."""
    folder = os.environ.get("BRANDCHECK_BRANDS")
    paths = sorted(Path(folder).glob("*.yml")) if folder else list(bundled_brands().values())
    if not paths:
        raise RuleFileError(f"No .yml rule files in {folder}")
    return [load_brand(p) for p in paths]
