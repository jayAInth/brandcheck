"""Measure the network check on the synthetic Wendelrad network, against truth.yml.

    uv run python evals/network.py           replay saved model answers, no key needed
    uv run python evals/network.py --live    ask the model for every answer that is not saved yet

Writes network_results.json. CI replays and fails if the numbers differ from the saved file.
After the first run on this data, two rule details changed (dates that look like phone numbers, and
one finding per text for the form of address). The numbers stayed the same.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from pathlib import Path
from typing import Any

import yaml

from brandcheck.cases import CaseLog
from brandcheck.content import Item, read_content
from brandcheck.llm import LiveModel, RecordedModel, Settings
from brandcheck.network import load_network
from brandcheck.network_run import CaseFinding, Run, check_network, overview

HERE = Path(__file__).parent
FOLDER = HERE.parent / "networks" / "wendelrad"
PERIODS = {
    "2026-10": (date(2026, 10, 1), date(2026, 10, 31)),
    "2026-11": (date(2026, 11, 1), date(2026, 11, 30)),
}


def right(finding: CaseFinding, expected: list[dict[str, str]], text: str) -> bool:
    for e in expected:
        if e["rule"] != finding.rule_id:
            continue
        if e["quote"] == "*":
            return True
        start = text.index(e["quote"])
        if finding.start < start + len(e["quote"]) and start < finding.end:
            return True
    return False


def tally(rows: list[dict[str, Any]]) -> dict[str, Any]:
    expected, found, false = (sum(r[k] for r in rows) for k in ("expected", "found", "false"))
    return {
        "expected": expected,
        "found": found,
        "false_alarms": false,
        "precision": round(found / (found + false), 3) if found + false else None,
        "recall": round(found / expected, 3) if expected else None,
    }


def score_item(item: Item, findings: list[CaseFinding], truth: dict[str, Any]) -> dict[str, Any]:
    expected = truth.get(item.id, {}).get("expected", [])
    missed = [e for e in expected if not any(right(f, [e], item.text) for f in findings)]
    false = [f for f in findings if not right(f, expected, item.text)]
    return {
        "item": item.id,
        "location": item.location,
        "expected": len(expected),
        "found": len(expected) - len(missed),
        "false": len(false),
        "clean": not expected,
        "missed": [e["rule"] for e in missed],
        "false_alarms": [{"rule": f.rule_id, "quote": f.quote} for f in false],
        "note": truth.get(item.id, {}).get("note"),
    }


def measure(runs: dict[str, Run], truth: dict[str, Any], judged: set[str]) -> dict[str, Any]:
    def part(rules_by_model: bool) -> list[dict[str, Any]]:
        rows = []
        for run in runs.values():
            for place in run.locations:
                for item in place.items:
                    wanted = {
                        k: v | {"expected": [
                            e for e in v["expected"] if (e["rule"] in judged) == rules_by_model
                        ]}
                        for k, v in truth.items() if k == item.id
                    }  # fmt: skip
                    found = [
                        f for f in place.findings
                        if f.item == item.id and (f.rule_id in judged) == rules_by_model
                    ]  # fmt: skip
                    rows.append(score_item(item, found, wanted))
        return rows

    code, model = part(False), part(True)
    result: dict[str, Any] = {}
    for name, rows in {"code": code, "model": model}.items():
        clean = [r for r in rows if r["clean"]]
        result[name] = tally(rows) | {
            "clean_texts": len(clean),
            "clean_texts_with_false_alarm": sum(bool(r["false"]) for r in clean),
            "mistakes": [
                {k: r[k] for k in ("item", "missed", "false_alarms", "note")}
                for r in rows
                if r["missed"] or r["false"]
            ],
        }
    places = [p.id for p in next(iter(runs.values())).locations]
    result["by_location"] = {
        p: {
            "texts": sum(r["location"] == p for r in code),
            "code": tally([r for r in code if r["location"] == p]),
            "model": tally([r for r in model if r["location"] == p]),
        }
        for p in places
    }
    return result


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true")
    args = parser.parse_args()
    settings = Settings.from_env() if args.live else None
    if args.live and not settings:
        sys.exit("Set LLM_BASE_URL, LLM_API_KEY and LLM_MODEL for --live.")

    network = load_network(FOLDER)
    listed = yaml.safe_load((FOLDER / "truth.yml").read_text(encoding="utf-8"))["items"]
    truth = {t["item"]: t for t in listed}
    judged = {r.id for r in network.brand.rules if r.type == "judgement"}
    live = LiveModel(settings) if settings else None
    model = RecordedModel(HERE / "network_recordings.json", live)
    runs = {}
    for name, period in PERIODS.items():
        items, problems = read_content(FOLDER / "content" / f"{name}.csv", network)
        runs[name] = check_network(network, items, period, model=model, problems=problems)

    result = measure(runs, truth, judged)
    texts = {i.text for r in runs.values() for p in r.locations for i in p.items}
    header: dict[str, Any] = {
        "dataset": "synthetic network, 12 locations, 2 months",
        "texts": sum(len(p.items) for r in runs.values() for p in r.locations),
        "different_texts": len(texts),
    }
    if live:
        model.prune()
    used = [model.entries[k] for k in sorted(model.used)]
    header |= {
        "models": sorted({e["model"] for e in used}),
        "recorded_on": sorted({e["recorded_on"] for e in used}),
        "requests": len(used),
        "input_tokens": sum(e["input_tokens"] for e in used),
        "output_tokens": sum(e["output_tokens"] for e in used),
    }
    # Before any person decided anything: model findings are unconfirmed and do not count.
    view = overview(network, runs["2026-11"], runs["2026-10"], CaseLog(None), PERIODS["2026-11"][1])
    result["status_november"] = {
        p.id: {"status": p.status, "trend": p.trend, "to_confirm": p.to_confirm}
        for p in view.locations
    }
    body = json.dumps(header | result, ensure_ascii=False, indent=1) + "\n"
    target = HERE / "network_results.json"
    changed = target.exists() and target.read_text(encoding="utf-8") != body
    target.write_text(body, encoding="utf-8")
    for name in ("code", "model"):
        s = result[name]
        print(
            f"{name:6} found {s['found']} of {s['expected']}, {s['false_alarms']} false alarms, "
            f"{s['clean_texts_with_false_alarm']} of {s['clean_texts']} clean texts affected"
        )
    if changed and not args.live:
        print("The replayed results differ from evals/network_results.json.")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
