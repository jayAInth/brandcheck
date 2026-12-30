"""What the locations published: rows from CSV or JSONL files."""

from __future__ import annotations

import csv
import hashlib
import io
import json
import re
from datetime import date
from pathlib import Path
from typing import Any

from pydantic import BaseModel

from .matcher import detect_language
from .network import Network
from .rules import Lang, RuleFileError

MAX_ROWS = 50_000
MAX_TEXT = 20_000
REQUIRED = ("location", "channel", "date", "text")


class Item(BaseModel):
    id: str
    location: str
    channel: str
    date: date
    url: str = ""
    lang: Lang
    text: str


class RowProblem(BaseModel):
    """A row that was not checked. It is reported, never dropped in silence."""

    file: str
    row: int
    problem: str


def parse_date(value: str) -> date:
    german = re.fullmatch(r"(\d{1,2})\.(\d{1,2})\.(\d{4})", value)
    if german:
        day, month, year = map(int, german.groups())
        return date(year, month, day)
    return date.fromisoformat(value[:10])


def _rows(raw: str, name: str) -> list[tuple[int, dict[str, Any] | None]]:
    if name.endswith((".jsonl", ".ndjson")):
        rows: list[tuple[int, dict[str, Any] | None]] = []
        for number, line in enumerate(raw.split("\n"), 1):
            if line.strip():
                try:
                    data = json.loads(line)
                except json.JSONDecodeError:
                    data = None
                rows.append((number, data if isinstance(data, dict) else None))
        return rows
    if name.endswith(".json"):  # the set-up file of the website carries its texts with it
        try:
            data = json.loads(raw)
        except json.JSONDecodeError as e:
            raise RuleFileError(f"{name} is not valid JSON: {e}") from e
        texts = data.get("texts") if isinstance(data, dict) else None
        if not isinstance(texts, list) or not texts:
            raise RuleFileError(f"{name} holds no texts. Give a file with --content.")
        return [(n, t if isinstance(t, dict) else None) for n, t in enumerate(texts, 1)]
    header = raw.partition("\n")[0]
    # Excel writes semicolons where the comma is the decimal sign, as in Germany.
    delimiter = ";" if header.count(";") > header.count(",") else ","
    reader = csv.DictReader(io.StringIO(raw, newline=""), delimiter=delimiter)
    missing = [c for c in REQUIRED if c not in (reader.fieldnames or [])]
    if missing:
        raise RuleFileError(f"{name}: these columns are missing: {', '.join(missing)}")
    return [(number, dict(row)) for number, row in enumerate(reader, 2)]


def read_content(path: Path, network: Network) -> tuple[list[Item], list[RowProblem]]:
    try:
        raw = path.read_text(encoding="utf-8-sig")
    except UnicodeDecodeError as e:
        raise RuleFileError(f'{path} is not UTF-8. In Excel, save as "CSV UTF-8".') from e
    except OSError as e:
        raise RuleFileError(f"Cannot read {path}: {e.strerror}") from e
    return parse_content(raw, path.name, network)


def parse_content(raw: str, name: str, network: Network) -> tuple[list[Item], list[RowProblem]]:
    rows = _rows(raw, name)
    if len(rows) > MAX_ROWS:
        raise RuleFileError(f"{name} has {len(rows)} rows. The limit is {MAX_ROWS}.")
    items: list[Item] = []
    problems: list[RowProblem] = []
    seen: set[str] = set()
    for number, row in rows:
        result = _item(row, network)
        if isinstance(result, Item) and result.id in seen:
            result = f"the id {result.id} was already used"
        if isinstance(result, str):
            problems.append(RowProblem(file=name, row=number, problem=result))
            continue
        seen.add(result.id)
        items.append(result)
    return items, problems


def _item(row: dict[str, Any] | None, network: Network) -> Item | str:
    if row is None:
        return "not a JSON object"
    value = {k: str(row.get(k) or "").strip() for k in (*REQUIRED, "id", "url", "lang")}
    empty = [c for c in REQUIRED if not value[c]]
    if empty:
        return f"empty: {', '.join(empty)}"
    if network.location(value["location"]) is None:
        return f"unknown location {value['location']}"
    if value["channel"] not in network.channels:
        return f"unknown channel {value['channel']}"
    if len(value["text"]) > MAX_TEXT:
        return f"longer than {MAX_TEXT} characters"
    try:
        day = parse_date(value["date"])
    except ValueError:
        return f"not a date: {value['date']}"
    lang = value["lang"].lower()
    if lang and lang not in ("de", "en"):
        return f"unsupported language {lang}"
    body = "\n".join(value[k] for k in ("location", "channel", "date", "url", "text"))
    return Item(
        id=value["id"] or hashlib.sha256(body.encode()).hexdigest()[:12],
        location=value["location"],
        channel=value["channel"],
        date=day,
        url=value["url"],
        lang="de" if lang == "de" else "en" if lang else detect_language(value["text"]),
        text=value["text"],
    )
