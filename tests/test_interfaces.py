"""Command line, HTTP API and MCP server."""

import asyncio
import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from mcp import Client
from typer.testing import CliRunner

from brandcheck import cli
from brandcheck.api import create_app
from brandcheck.cli import app
from brandcheck.llm import ModelError
from brandcheck.mcp_server import create_server
from brandcheck.service import MAX_TEXT, Service

runner = CliRunner()


@pytest.fixture
def text_file(tmp_path: Path) -> Path:
    path = tmp_path / "ad.txt"
    path.write_text("Neu:\nDie Wendelbox ist da.", encoding="utf-8")
    return path


def test_check_points_to_line_and_column(text_file: Path) -> None:
    result = runner.invoke(app, ["check", str(text_file), "-b", "wendelrad"])
    assert result.exit_code == 1
    assert "ad.txt:2:5 error" in result.output
    assert "NOT checked" in result.stderr


def test_exit_codes(text_file: Path, tmp_path: Path) -> None:
    def code(*args: str) -> int:
        return runner.invoke(app, ["check", *args]).exit_code

    clean = tmp_path / "clean.txt"
    clean.write_text("Wir sind in Kiel.", encoding="utf-8")
    long = tmp_path / "long.txt"
    long.write_text("Wir " + "und " * 30 + "du.", encoding="utf-8")
    assert code(str(clean), "-b", "wendelrad") == 0
    assert code(str(long), "-b", "wendelrad") == 0
    assert code(str(long), "-b", "wendelrad", "--fail-on", "warning") == 1
    assert code(str(clean), "-b", "nobody") == 2
    assert code(str(tmp_path / "none.txt"), "-b", "wendelrad") == 2
    assert code(str(clean), "-b", "wendelrad", "--judge") == 2


def test_judge_without_settings_names_them(text_file: Path) -> None:
    result = runner.invoke(app, ["check", str(text_file), "-b", "wendelrad", "--judge"])
    assert "LLM_BASE_URL, LLM_API_KEY and LLM_MODEL" in result.stderr


def test_formats(text_file: Path) -> None:
    github = runner.invoke(app, ["check", str(text_file), "-b", "wendelrad", "--format", "github"])
    assert f"::error file={text_file},line=2,col=5,title=product-names::" in github.stdout
    as_json = runner.invoke(app, ["check", str(text_file), "-b", "wendelrad", "--format", "json"])
    [report] = json.loads(as_json.stdout)
    assert report["findings"][0]["quote"] == "Wendelbox"
    assert report["judgement"]["status"] == "not_run"


def test_review_changes_only_what_was_accepted(tmp_path: Path) -> None:
    path = tmp_path / "ad.txt"
    path.write_bytes(b"Die Wendelbox.\r\nDas Transportrad.\r\n")
    log = tmp_path / "log.jsonl"
    args = ["review", str(path), "-b", "wendelrad", "--lang", "de", "--log", str(log)]
    result = runner.invoke(app, args, input="y\nn\n")
    assert "1 accepted, 1 rejected" in result.output
    assert path.read_bytes() == b"Die WendelBox.\r\nDas Transportrad.\r\n"
    assert [json.loads(line)["accepted"] for line in log.read_text().splitlines()] == [True, False]


def test_demo_needs_no_key_and_is_labelled() -> None:
    result = runner.invoke(app, ["demo"])
    assert result.exit_code == 0
    assert "DEMO" in result.output
    assert result.output.count("Not live.") == 3


def test_import_and_approve(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, scripted: Callable[..., Any]
) -> None:
    empty = dict.fromkeys("terms when any_of names form char max rule breaks fine".split())
    rule = {"id": "short", "type": "sentence_length", "severity": "error", "lang": ["en"]}
    rule |= empty | {"why": "x", "source_quote": "Five words at most.", "max_words": 5}
    monkeypatch.setattr(cli, "live_model", lambda required: scripted({"rules": [rule]}))
    document, out = tmp_path / "guide.md", tmp_path / "acme.yml"
    document.write_text("Five words at most.")
    args = ["import", str(document), "--id", "acme", "--name", "Acme", "-o", str(out)]
    assert runner.invoke(app, args).exit_code == 0
    assert runner.invoke(app, args).exit_code == 2  # never overwrites

    monkeypatch.undo()
    text = tmp_path / "t.txt"
    text.write_text("One two three four five six.")
    check = ["check", str(text), "-b", str(out)]
    before = runner.invoke(app, check)
    assert before.exit_code == 0
    assert "Draft rules were ignored: short" in before.stderr
    result = runner.invoke(app, ["approve", str(out), "--by", "Kim"], input="a\n")
    assert "Five words at most." in result.output
    assert runner.invoke(app, check).exit_code == 1


def test_api() -> None:
    client = TestClient(create_app(Service()))
    assert {b["id"] for b in client.get("/brands").json()} == {"wendelrad", "perlbrack"}
    assert client.get("/brands/wendelrad").json()["name"] == "Wendelrad"
    body = {"text": "🚲 Die Wendelbox.", "brand": "wendelrad", "lang": "de"}
    report = client.post("/check", json=body).json()
    assert [(f["start"], f["end"]) for f in report["findings"]] == [(6, 15)]
    result = client.post("/suggest", json=body).json()
    assert result["suggestions"][0]["edit"]["replacement"] == "WendelBox"


@pytest.mark.parametrize(
    ("body", "status"),
    [
        ({"text": "x", "brand": "../../etc/passwd"}, 404),
        ({"text": "", "brand": "wendelrad"}, 422),
        ({"text": "x" * (MAX_TEXT + 1), "brand": "wendelrad"}, 422),
        ({"text": "x", "brand": "wendelrad", "lang": "fr"}, 422),
    ],
)
def test_api_refuses(body: dict[str, str], status: int) -> None:
    assert TestClient(create_app(Service())).post("/check", json=body).status_code == status


def test_api_reports_a_failing_model() -> None:
    class Down:
        kind = "live"

        def ask(self, *_: Any) -> Any:
            raise ModelError("Cannot reach the model.")

    client = TestClient(create_app(Service(model=Down())))  # type: ignore[arg-type]
    response = client.post("/check", json={"text": "Hallo.", "brand": "wendelrad"})
    assert response.status_code == 502
    assert response.json() == {"detail": "Cannot reach the model."}


def test_mcp_server() -> None:
    async def talk() -> None:
        async with Client(create_server(Service())) as client:
            tools = {t.name for t in (await client.list_tools()).tools}
            assert tools == {"list_brands", "get_rules", "check_text", "suggest_edits"}
            args = {"text": "Die Wendelbox ist da.", "brand": "wendelrad"}
            result = await client.call_tool("check_text", args)
            assert result.structured_content is not None
            assert result.structured_content["findings"][0]["quote"] == "Wendelbox"
            assert result.structured_content["judgement"]["status"] == "not_run"
            unknown = await client.call_tool("check_text", args | {"brand": "nobody"})
            assert unknown.is_error

    asyncio.run(talk())
