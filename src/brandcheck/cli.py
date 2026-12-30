"""Command line."""

from __future__ import annotations

import json
import sys
from datetime import UTC, date, datetime
from enum import StrEnum
from pathlib import Path
from typing import Annotated

import typer
import yaml

from .checker import check as run_check
from .cli_common import NO_MODEL, Format, Language, fail, live_model
from .edits import Suggestion, apply_edits
from .edits import suggest as run_suggest
from .findings import Report
from .importer import decide, import_guideline
from .llm import ModelError, RecordedModel
from .network_cli import app as network_app
from .rules import (
    Brand,
    Judgement,
    Lang,
    RuleFileError,
    bundled_brands,
    data_dir,
    dump_brand,
    load_brand,
    resolve_brand,
)

app = typer.Typer(
    add_completion=False,
    no_args_is_help=True,
    help="Check marketing text against a company's own brand rules.",
    pretty_exceptions_enable=False,
)

app.add_typer(network_app, name="network")


class Level(StrEnum):
    error = "error"
    warning = "warning"
    info = "info"


BrandOption = Annotated[
    str, typer.Option("--brand", "-b", help="Rule file (.yml) or the id of a bundled example.")
]
LangOption = Annotated[Language, typer.Option("--lang", help="Language of the text.")]


def _brand(name: str) -> Brand:
    try:
        return resolve_brand(name)
    except RuleFileError as e:
        raise fail(str(e)) from e


def _read(path: Path) -> str:
    if str(path) == "-":
        return sys.stdin.read()
    try:
        # newline="" keeps CRLF files as they are, so saved edits do not touch other lines.
        with path.open(encoding="utf-8", newline="") as f:
            return f.read()
    except UnicodeDecodeError as e:
        raise fail(f"{path} is not UTF-8 text.") from e
    except OSError as e:
        raise fail(f"Cannot read {path}: {e.strerror}") from e


def _write(path: Path, text: str) -> None:
    with path.open("w", encoding="utf-8", newline="") as f:
        f.write(text)


def _lang(choice: Language) -> Lang | None:
    return None if choice is Language.auto else choice.value  # type: ignore[return-value]


def _position(text: str, offset: int) -> tuple[int, int]:
    return text.count("\n", 0, offset) + 1, offset - text.rfind("\n", 0, offset)


def _is_markdown(path: Path) -> bool:
    return path.suffix.lower() in {".md", ".mdx", ".markdown"}


def _judgement_note(report: Report) -> str | None:
    run = report.judgement
    match run.status:
        case "not_run":
            return f"Judgement rules were NOT checked. {run.note or ''}".strip()
        case "recorded":
            return f"Judgement rules: saved answers from {run.model}, {run.recorded_on}. Not live."
        case "live":
            dropped = f" {run.dropped} finding(s) dropped: quote not in the text." * bool(
                run.dropped
            )
            return f"Judgement rules: checked live by {run.model}.{dropped}"
        case _:
            return None


def _print_text(name: str, text: str, report: Report) -> None:
    colours = {"error": "red", "warning": "yellow", "info": "blue"}
    for f in report.findings:
        line, column = _position(text, f.start)
        typer.secho(f"{name}:{line}:{column} {f.severity}", fg=colours[f.severity], nl=False)
        typer.echo(f" [{f.rule_id}, {f.confidence}] {f.quote!r}\n    {f.message}")
        if f.fix:
            typer.echo(f"    fix: {f.fix.replacement.strip()!r}")
    if not report.findings:
        typer.echo(f"{name}: nothing found")


def _escape(value: str, *, property: bool = False) -> str:
    value = value.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
    return value.replace(":", "%3A").replace(",", "%2C") if property else value


def _print_github(name: str, text: str, report: Report) -> None:
    for f in report.findings:
        line, column = _position(text, f.start)
        level = {"error": "error", "warning": "warning", "info": "notice"}[f.severity]
        typer.echo(
            f"::{level} file={_escape(name, property=True)},line={line},col={column},"
            f"title={_escape(f.rule_id, property=True)}::{_escape(f'{f.quote}: {f.message}')}"
        )


@app.command()
def check(
    files: Annotated[list[Path], typer.Argument(help="Text or Markdown files, or - for stdin.")],
    brand: BrandOption,
    lang: LangOption = Language.auto,
    format: Annotated[Format, typer.Option(help="Output format.")] = Format.text,
    fail_on: Annotated[Level, typer.Option(help="Lowest severity that fails.")] = Level.error,
    judge: Annotated[
        bool | None,
        typer.Option(
            "--judge/--no-judge",
            help="Check judgement rules with a model. Default: only if one is configured.",
        ),
    ] = None,
) -> None:
    """Report rule violations. Exit code 0: fine, 1: violations, 2: could not check."""
    rules = _brand(brand)
    model = None if judge is False else live_model(required=judge is True)
    severe = list(Level)[: list(Level).index(fail_on) + 1]
    failed = False
    reports = []
    notes: list[str] = []
    for path in files:
        text = _read(path)
        try:
            report = run_check(
                text, rules, lang=_lang(lang), model=model, markdown=_is_markdown(path)
            )
        except ModelError as e:
            raise fail(str(e)) from e
        failed |= any(f.severity in severe for f in report.findings)
        reports.append({"file": str(path), **report.model_dump(mode="json")})
        note = _judgement_note(report)
        if note and note not in notes:
            notes.append(note)
        if format is Format.text:
            _print_text(str(path), text, report)
        elif format is Format.github:
            _print_github(str(path), text, report)
    if format is Format.json:
        typer.echo(json.dumps(reports, ensure_ascii=False, indent=2))
    if rules.drafts:
        notes.append(f"Draft rules were ignored: {', '.join(rules.drafts)}")
    for note in notes:
        typer.echo(note, err=True)
    raise typer.Exit(1 if failed else 0)


def _suggestions(path: Path, rules: Brand, lang: Language) -> tuple[str, list[Suggestion]]:
    text = _read(path)
    model = live_model(required=False)
    markdown = _is_markdown(path)
    try:
        report = run_check(text, rules, lang=_lang(lang), model=model, markdown=markdown)
        found = run_suggest(text, report.findings, rules, report.lang, model, markdown=markdown)
    except ModelError as e:
        raise fail(str(e)) from e
    if model is None:
        typer.echo(f"Only ready-made fixes are shown. {NO_MODEL}", err=True)
    return text, found


@app.command()
def suggest(file: Path, brand: BrandOption, lang: LangOption = Language.auto) -> None:
    """Print suggested edits as JSON. Changes nothing."""
    _, found = _suggestions(file, _brand(brand), lang)
    typer.echo(json.dumps([s.model_dump() for s in found], ensure_ascii=False, indent=2))


def _show(s: Suggestion) -> None:
    typer.secho(f"\n[{', '.join(s.rule_ids)}] from {s.source}", bold=True)
    if s.before:
        typer.secho(f"  - {s.before}", fg="red")
    typer.secho(f"  + {s.edit.replacement.strip()}", fg="green")


@app.command()
def review(
    file: Path,
    brand: BrandOption,
    lang: LangOption = Language.auto,
    log: Annotated[Path | None, typer.Option(help="Append each decision to this file.")] = None,
) -> None:
    """Go through the suggested edits and accept or reject each one."""
    if str(file) == "-":
        raise fail("review needs a file it can save to.")
    rules = _brand(brand)
    text, found = _suggestions(file, rules, lang)
    accepted = []
    decisions = []
    for s in (s for s in found if s.status == "offered"):
        _show(s)
        yes = typer.confirm("  Accept this edit?", default=False)
        if yes:
            accepted.append(s.edit)
        decisions.append({"accepted": yes, **s.model_dump()})
    withheld = [s for s in found if s.status == "withheld"]
    for s in withheld:
        typer.echo(
            f"\nNo safe edit for [{', '.join(s.rule_ids)}] {s.before!r}: {'; '.join(s.problems)}"
        )
    if accepted:
        _write(file, apply_edits(text, accepted))
    if log and decisions:
        stamp = {"file": str(file), "brand": rules.id, "brand_version": rules.version}
        stamp["at"] = datetime.now(UTC).isoformat(timespec="seconds")
        with log.open("a", encoding="utf-8") as f:
            f.writelines(json.dumps({**stamp, **d}, ensure_ascii=False) + "\n" for d in decisions)
    typer.echo(f"\n{len(accepted)} accepted, {len(decisions) - len(accepted)} rejected.")


@app.command("import")
def import_(
    document: Annotated[Path, typer.Argument(help="Guideline as .md or .txt.")],
    brand_id: Annotated[str, typer.Option("--id", help="Short id, for example acme.")],
    name: Annotated[str, typer.Option(help="Brand name.")],
    out: Annotated[Path, typer.Option("--out", "-o", help="Where to write the draft.")],
) -> None:
    """Read a guideline document and write DRAFT rules. Drafts are not enforced."""
    if out.exists():
        raise fail(f"{out} already exists.")
    text = _read(document)
    model = live_model(required=True)
    assert model is not None  # noqa: S101 - required=True exits otherwise
    try:
        result = import_guideline(text, brand_id, name, model)
    except (ModelError, RuleFileError) as e:
        raise fail(str(e)) from e
    _write(out, dump_brand(result.brand))
    typer.echo(f"{len(result.brand.rules)} draft rules written to {out}.")
    for reason in result.skipped:
        typer.echo(f"  left out: {reason}")
    typer.echo(f"Nothing is enforced yet. Next: brandcheck approve {out} --by YOUR-NAME")


@app.command()
def approve(
    file: Path, by: Annotated[str, typer.Option(help="Who approves. Stored in the file.")]
) -> None:
    """Go through draft rules one by one: approve, reject or leave as draft."""
    try:
        brand = load_brand(file)
    except RuleFileError as e:
        raise fail(str(e)) from e
    approved: set[str] = set()
    rejected: set[str] = set()
    for rule in brand.rules:
        if rule.active:
            continue
        typer.secho(f"\n{rule.id} ({rule.type}, {rule.severity})", bold=True)
        hidden = {"id", "type", "severity", "approval"}
        details = rule.model_dump(mode="json", exclude=hidden, exclude_defaults=True)
        typer.echo(yaml.safe_dump(details, allow_unicode=True, sort_keys=False).rstrip())
        if rule.approval and rule.approval.source_quote:
            typer.secho(f"From the document: {rule.approval.source_quote}", fg="blue")
        answer = typer.prompt("approve, reject or skip? [a/r/s]", default="s", show_default=False)
        if answer.lower().startswith("a"):
            approved.add(rule.id)
        elif answer.lower().startswith("r"):
            rejected.add(rule.id)
    try:
        result = decide(brand, approved, rejected, by, date.today())
    except RuleFileError as e:
        raise fail(str(e)) from e
    _write(file, dump_brand(result))
    typer.echo(
        f"\n{len(approved)} approved, {len(rejected)} rejected, {len(result.drafts)} still draft."
    )


@app.command()
def brands() -> None:
    """List the bundled example brands. Both are fictional."""
    for path in bundled_brands().values():
        b = load_brand(path)
        judged = sum(isinstance(r, Judgement) for r in b.rules)
        typer.echo(f"{b.id} {b.version}: {len(b.rules)} rules, {judged} need a model. {b.about}")


@app.command()
def demo() -> None:
    """Check three bundled example texts without a key. Model findings are saved answers."""
    typer.secho("DEMO: fictional brands, synthetic texts, saved model answers.\n", bold=True)
    examples = yaml.safe_load((data_dir() / "evals" / "dataset.yml").read_text(encoding="utf-8"))
    model = RecordedModel(data_dir() / "evals" / "recordings.json")
    for item in (e for e in examples["texts"] if e.get("demo")):
        report = run_check(item["text"], _brand(item["brand"]), lang=item["lang"], model=model)
        typer.echo(f"--- {item['id']} ({item['brand']})\n{item['text'].strip()}\n")
        _print_text(item["id"], item["text"], report)
        typer.echo(f"{_judgement_note(report)}\n")


@app.command()
def serve(host: str = "127.0.0.1", port: int = 8000) -> None:
    """Start the HTTP API."""
    try:
        import uvicorn

        from .api import create_app
    except ImportError as e:
        raise fail(
            "The API needs the optional packages of the extra 'api' (fastapi, uvicorn)."
        ) from e
    uvicorn.run(create_app(), host=host, port=port)


@app.command()
def mcp() -> None:
    """Start the MCP server on stdin and stdout."""
    try:
        from .mcp_server import create_server
    except ImportError as e:
        raise fail("The MCP server needs the optional package of the extra 'mcp' (mcp).") from e
    create_server().run("stdio")
