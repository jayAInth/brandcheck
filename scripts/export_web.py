"""Write the files the website and the browser tests read. CI fails if they are out of date.

uv run python scripts/export_web.py
"""

from __future__ import annotations

import json
import random
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import yaml

from brandcheck.cases import CaseLog
from brandcheck.checker import check
from brandcheck.content import read_content
from brandcheck.edits import suggest
from brandcheck.franchise import match_item
from brandcheck.llm import NoRecording, RecordedModel
from brandcheck.matcher import detect_language, match_rules
from brandcheck.message import GERMAN, TEXTS, WORDS_DE, draft_message
from brandcheck.network import Location, Network, load_network
from brandcheck.network_run import check_network, overview, record_new_cases
from brandcheck.rules import bundled_brands, load_brand

ROOT = Path(__file__).parents[1]
DATA = ROOT / "web" / "src" / "data"
FIRST = ["w05", "p10"]  # shown when a brand is opened
MORE_EXAMPLES = {"w05", "w13", "p13"}
PIECES = [
    "Sie", "sie", "Ihr", "ihnen", "du", "Dein", "EUCH", "Reichweite", "Zinsen", "2,1% interest",
    "kostenlos", "Gratis", "revolutionäre", "revolutiona\u0308r", "Lastenfahrrad", "wendel box",
    "WendelBox", "Perlkonto Plus", "Beleg-Fach", "#wendelbox", "a@wendelrad.example",
    "www.gratis.example/x", "🚲", "👩‍👧", "z. B.", "Dr.", "am 3.", "Mai", "in 2024.", "We", "It’s",
    "can’t lose", "!", "!!", ".", "?", "…", "„", "“", ":", "\n", "\n\n", "\n- ", "\n## ", "\u00a0",
    "soft\u00adware", "du\u0308nn", "straße", "ΣΑΣ", "İstanbul",
    "Der Zinssatz ist variabel.", "and the", "und",
]  # fmt: skip


def dump(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


MONTHS = {
    "2026-10": (date(2026, 10, 1), date(2026, 10, 31)),
    "2026-11": (date(2026, 11, 1), date(2026, 11, 30)),
}
# Texts that every location gets in the shared network fixture, on three different days.
LOCAL_PIECES = [
    "Herbstaktion: 59 Euro!", "Hafentarif: 7 Euro.", "Das Monatsabo kostet 79,90 €.",
    "€89 im Monatsabo.", "20 Prozent Nachlass", "Winterwochen, 15% Rabatt.", "Ruf 040 66969 103",
    "+49 (0)40 / 66969-104", "KIEL@wendelrad.example", "info@post.example", "Beispielufer 12",
    "24937 Kiel", "wendelrad kiel", "Radhof Altona", "Wendelrad Hamburg Altona", "Impressum",
    "Musterrad Kiel GmbH", "Los! Los! Los!", "Sie finden Ihr Rad", "am 01-05-2026", "🚲", ".", "\n",
    "Das Rad kostet 1.299,00 Euro.", "day rental for 12 euros", "Landunter-Preise",
]  # fmt: skip


def effective_rules(network: Network, place: Location) -> list[dict[str, Any]]:
    """What differs from the brand file for one location, for each stretch of time."""
    ends = {a.until for c in network.changes if c.target.covers(place) for a in c.adjust if a.until}
    base = {r.id: r.model_dump(mode="json") for r in network.brand.rules}
    stretches = []
    for end in [*sorted(ends), None]:
        day = end or max([*ends, date(2000, 1, 1)]) + timedelta(days=1)
        rules = [r.model_dump(mode="json") for r in network.brand_for(place, day).rules]
        stretches.append(
            {
                "until": end.isoformat() if end else None,
                "off": sorted(set(base) - {r["id"] for r in rules}),
                "rules": [r for r in rules if base.get(r["id"]) != r],
            }
        )
    return stretches


def export_network(recorded: RecordedModel) -> None:
    network = load_network(ROOT / "networks" / "wendelrad")
    months = {}
    runs = {}
    code_runs = {}
    for name, period in MONTHS.items():
        items, _ = read_content(
            ROOT / "networks" / "wendelrad" / "content" / f"{name}.csv", network
        )
        runs[name] = check_network(network, items, period, model=recorded)
        code_runs[name] = check_network(network, items, period)
        months[name] = {
            "from": period[0].isoformat(),
            "to": period[1].isoformat(),
            "items": [i.model_dump(mode="json") for i in items],
            "model_findings": [
                f.model_dump(mode="json", exclude={"case"})
                for p in runs[name].locations
                for f in p.findings
                if f.rule_type == "judgement"
            ],
        }
    judgement = runs["2026-11"].judgement
    data = {
        "id": network.id,
        "name": network.name,
        "brand": network.brand.model_dump(mode="json"),
        "settings": network.settings.model_dump(mode="json"),
        "channels": network.channels,
        "shared_contacts": network.shared_contacts.model_dump(mode="json"),
        "rules": [r.model_dump(mode="json") for r in network.rules],
        "offers": [o.model_dump(mode="json") for o in network.offers],
        "changes": [
            {"target": str(c.target)}
            | c.model_dump(mode="json", include={"adjust"}, exclude_none=True)
            for c in network.changes
        ],
        "locations": [
            p.model_dump(mode="json", exclude={"pages"})
            | {"stretches": effective_rules(network, p)}
            for p in network.locations
        ],
        "months": months,
        "model": judgement.model,
        "recorded_on": judgement.recorded_on,
        "message": {"texts": TEXTS, "german": GERMAN, "words": WORDS_DE},
    }
    dump(DATA / "network.json", data)

    # The browser has to come to the same findings, numbers and messages.
    rng = random.Random(5)  # noqa: S311 - test data, not a secret
    samples = [(i, i.text) for m in code_runs.values() for p in m.locations for i in p.items]
    template = samples[0][0]
    for place in network.locations:
        for day in (date(2026, 9, 1), date(2026, 10, 31), date(2027, 1, 1)):
            for channel in ("website", "imprint"):
                pieces = " ".join(rng.choices(LOCAL_PIECES, k=7))
                changes = {"location": place.id, "date": day, "channel": channel, "text": pieces}
                samples.append((template.model_copy(update=changes), pieces))
    today = date(2026, 12, 20)
    log = CaseLog(None)
    for name, run in code_runs.items():
        record_new_cases(run, log, MONTHS[name][1])
    view = overview(network, code_runs["2026-11"], code_runs["2026-10"], log, today)
    dump(
        ROOT / "fixtures" / "network.json",
        {
            "items": [
                {
                    "location": i.location,
                    "date": i.date.isoformat(),
                    "channel": i.channel,
                    "lang": i.lang,
                    "text": text,
                    "findings": [
                        [f.rule_id, f.start, f.end, f.message]
                        for f in match_item(
                            text, i.lang, i.date, i.channel, _known(network, i.location), network
                        )
                    ],
                }
                for i, text in samples
            ],
            "today": today.isoformat(),
            "locations": [
                {
                    "id": p.id,
                    "words": p.words,
                    "share": p.share and p.share.model_dump(),
                    "earlier_share": p.earlier_share and p.earlier_share.model_dump(),
                    "status": p.status,
                    "trend": p.trend,
                    "open_cases": p.open_cases,
                    "overdue": sum(c.status.overdue for c in p.cases),
                    "message_de": draft_message(network, p, "de"),
                    "message_en": draft_message(network, p, "en"),
                }
                for p in view.locations
            ],
        },
    )


def _known(network: Network, location: str) -> Location:
    place = network.location(location)
    if place is None:
        raise KeyError(location)
    return place


def main() -> None:
    brands = {k: load_brand(p) for k, p in reversed(bundled_brands().items())}
    texts = yaml.safe_load((ROOT / "evals" / "dataset.yml").read_text(encoding="utf-8"))["texts"]
    recorded = RecordedModel(ROOT / "evals" / "recordings.json")

    dump(
        DATA / "brands.json",
        [b.model_dump(mode="json", exclude={"protected_names"}) for b in brands.values()],
    )

    examples = []
    for t in sorted(texts, key=lambda t: t["id"] not in FIRST):
        if not (t.get("edit_sample") or t["id"] in MORE_EXAMPLES):
            continue
        brand = brands[t["brand"]]
        report = check(t["text"], brand, lang=t["lang"], model=recorded)
        try:
            found = suggest(t["text"], report.findings, brand, t["lang"], recorded)
        except NoRecording:  # edits were only measured for real violations, not false alarms
            found = []
        examples.append(
            {
                "id": t["id"],
                "brand": t["brand"],
                "lang": t["lang"],
                "kind": t["kind"],
                "text": t["text"],
                "model": report.judgement.model,
                "recorded_on": report.judgement.recorded_on,
                "findings": [f.model_dump() for f in report.findings if f.rule_type == "judgement"],
                "suggestions": [s.model_dump() for s in found if s.source == "model"],
            }
        )
    dump(DATA / "examples.json", examples)
    for source, target in {
        "results": "results.json",
        "network_results": "network_results.json",
    }.items():
        saved = (ROOT / "evals" / f"{source}.json").read_text("utf-8")
        dump(DATA / target, json.loads(saved))
    export_network(RecordedModel(ROOT / "evals" / "network_recordings.json"))
    # The page offers the last month as a sample file.
    sample = ROOT / "networks" / "wendelrad" / "content" / "2026-11.csv"
    (ROOT / "web" / "public" / "sample.csv").write_bytes(sample.read_bytes())

    # Every evaluation text plus random mixtures of awkward pieces, with what Python finds.
    rng = random.Random(7)  # noqa: S311 - test data, not a secret
    samples = [t["text"] for t in texts]
    for _ in range(300):
        pieces = rng.choices(PIECES, k=rng.randint(3, 14))
        samples.append("".join(p + rng.choice([" ", " ", ""]) for p in pieces))
    dump(
        ROOT / "fixtures" / "parity.json",
        [
            {
                "text": s,
                "lang": detect_language(s),
                "findings": {
                    b.id: [
                        [
                            f.rule_id,
                            f.start,
                            f.end,
                            f.message,
                            f.fix and list(f.fix.model_dump().values()),
                        ]
                        for f in match_rules(s, b, detect_language(s))
                    ]
                    for b in brands.values()
                },
            }
            for s in samples
        ],
    )


if __name__ == "__main__":
    main()
