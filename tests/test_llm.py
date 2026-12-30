import json
from pathlib import Path
from typing import Any

import httpx
import pytest
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

from brandcheck import llm
from brandcheck.llm import Answer, LiveModel, ModelError, NoRecording, RecordedModel, Settings


class Number(Answer):
    n: int


def reply(content: str, status: int = 200) -> httpx.Response:
    usage = {"prompt_tokens": 7, "completion_tokens": 3}
    body = {"model": "m-1", "choices": [{"message": {"content": content}}], "usage": usage}
    return httpx.Response(status, json=body)


def live(*replies: Any) -> tuple[LiveModel, list[httpx.Request]]:
    queue = list(replies)
    seen: list[httpx.Request] = []

    def handle(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        item = queue.pop(0)
        if isinstance(item, Exception):
            raise item
        return item

    client = httpx.Client(transport=httpx.MockTransport(handle))
    settings = Settings("http://model.example/v1", "secret-key", "m")
    return LiveModel(settings, client=client, retry_wait=0), seen


def test_a_good_answer() -> None:
    model, seen = live(reply('{"n": 4}'))
    assert model.ask("t", "s", "u", Number).n == 4
    body = json.loads(seen[0].content)
    assert body["response_format"]["json_schema"]["strict"] is True
    assert body["response_format"]["json_schema"]["schema"]["additionalProperties"] is False
    assert model.usage == {"input_tokens": 7, "output_tokens": 3, "requests": 1}


@pytest.mark.parametrize(
    "first", [reply("not json"), reply("", 503), reply("", 429), httpx.ConnectError("x")]
)
def test_one_retry(first: Any) -> None:
    model, seen = live(first, reply('{"n": 1}'))
    assert model.ask("t", "s", "u", Number).n == 1
    assert len(seen) == 2


@pytest.mark.parametrize(
    ("replies", "message", "calls"),
    [
        ([reply('{"n": "x"}')] * 2, "required structure", 2),
        ([httpx.ConnectError("x")] * 2, "Cannot reach the model", 2),
        ([reply("", 401)], "LLM_API_KEY", 1),
        ([reply("", 404)], "LLM_MODEL", 1),
        ([httpx.Response(200, text="<html>")], "OpenAI chat format", 1),
    ],
)
def test_errors_are_readable_and_hide_the_key(replies: Any, message: str, calls: int) -> None:
    model, seen = live(*replies)
    with pytest.raises(ModelError, match=message) as error:
        model.ask("t", "s", "u", Number)
    assert "secret-key" not in str(error.value)
    assert len(seen) == calls


def test_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    assert Settings.from_env() is None
    monkeypatch.setenv("LLM_BASE_URL", "http://model.example/v1/")
    with pytest.raises(ModelError, match="LLM_API_KEY, LLM_MODEL"):
        Settings.from_env()
    monkeypatch.setenv("LLM_API_KEY", "k")
    monkeypatch.setenv("LLM_MODEL", "m")
    assert Settings.from_env() == Settings("http://model.example/v1", "k", "m")
    monkeypatch.setenv("LLM_BASE_URL", "model.example")
    with pytest.raises(ModelError, match="http"):
        Settings.from_env()


def test_recording_then_replay(tmp_path: Path) -> None:
    path = tmp_path / "r.json"
    model, seen = live(reply('{"n": 5}'))
    recorder = RecordedModel(path, model)
    assert recorder.ask("t", "s", "u", Number).n == 5
    assert recorder.ask("t", "s", "u", Number).n == 5
    assert len(seen) == 1

    replay = RecordedModel(path)
    assert replay.ask("t", "s", "u", Number).n == 5
    assert replay.describe()[0] == "m-1"
    with pytest.raises(NoRecording):
        replay.ask("t", "s", "another text", Number)


def test_the_trace_has_token_counts_but_no_text(monkeypatch: pytest.MonkeyPatch) -> None:
    exporter = InMemorySpanExporter()
    provider = TracerProvider()
    provider.add_span_processor(SimpleSpanProcessor(exporter))
    monkeypatch.setattr(llm, "tracer", provider.get_tracer("test"))
    model, _ = live(reply('{"n": 4}'))
    model.ask("find", "s", "unpublished copy", Number)
    [span] = exporter.get_finished_spans()
    assert span.attributes is not None
    assert span.attributes["gen_ai.usage.input_tokens"] == 7
    assert span.attributes["gen_ai.response.model"] == "m-1"
    assert "unpublished" not in span.to_json()
