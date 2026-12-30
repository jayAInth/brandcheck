"""One small client for any OpenAI-compatible endpoint, plus replay of saved answers."""

from __future__ import annotations

import hashlib
import json
import os
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Literal, Protocol

import httpx
from opentelemetry import trace
from pydantic import BaseModel, ConfigDict, ValidationError

tracer = trace.get_tracer("brandcheck")


class ModelError(Exception):
    """The model could not be used. The message is meant for the user."""


class NoRecording(ModelError):
    """Replay mode has no saved answer for this exact request."""


class Answer(BaseModel):
    """Base class for structured answers. Strict mode needs closed objects."""

    model_config = ConfigDict(extra="forbid")


class Model(Protocol):
    kind: Literal["live", "recorded"]

    def ask[T: Answer](self, task: str, system: str, user: str, shape: type[T]) -> T: ...

    def describe(self) -> tuple[str | None, str | None]:
        """Model name and, for replay, the day the answer was recorded."""


@dataclass(frozen=True)
class Settings:
    base_url: str
    api_key: str
    model: str

    @classmethod
    def from_env(cls) -> Settings | None:
        """None when nothing is configured. An error when only part of it is."""
        names = ("LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL")
        values = [os.environ.get(n, "").strip() for n in names]
        if not any(values):
            return None
        missing = [n for n, v in zip(names, values, strict=True) if not v]
        if missing:
            raise ModelError(
                f"Model settings are incomplete. Please also set: {', '.join(missing)}. "
                "See .env.example."
            )
        if not values[0].startswith(("http://", "https://")):
            raise ModelError("LLM_BASE_URL must start with http:// or https://")
        return cls(values[0].rstrip("/"), values[1], values[2])


def request_key(system: str, user: str, shape: type[Answer]) -> str:
    body = json.dumps([system, user, shape.model_json_schema()], ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(body.encode()).hexdigest()[:24]


class LiveModel:
    kind: Literal["live", "recorded"] = "live"

    def __init__(
        self, settings: Settings, *, client: httpx.Client | None = None, retry_wait: float = 1.0
    ) -> None:
        self.settings = settings
        self.client = client or httpx.Client(timeout=120)
        self.retry_wait = retry_wait
        self.usage: dict[str, int] = {"input_tokens": 0, "output_tokens": 0, "requests": 0}
        self.model_name = settings.model

    def describe(self) -> tuple[str | None, str | None]:
        return self.model_name, None

    def ask[T: Answer](self, task: str, system: str, user: str, shape: type[T]) -> T:
        payload = {
            "model": self.settings.model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            "response_format": {
                "type": "json_schema",
                "json_schema": {"name": task, "strict": True, "schema": shape.model_json_schema()},
            },
        }
        problem = ""
        for attempt in range(2):
            if attempt:
                time.sleep(self.retry_wait)
            try:
                return shape.model_validate_json(self._send(task, payload))
            except ValidationError:
                problem = "The model's answer did not have the required structure."
            except _Retryable as e:
                problem = str(e)
        raise ModelError(f"{problem} Tried twice.")

    def _send(self, task: str, payload: dict[str, Any]) -> str:
        # GenAI semantic conventions. Prompt and answer text are left out on purpose:
        # unpublished marketing copy does not belong in a trace backend.
        with tracer.start_as_current_span(f"chat {self.settings.model}") as span:
            span.set_attribute("gen_ai.operation.name", "chat")
            span.set_attribute("gen_ai.provider.name", "openai")
            span.set_attribute("gen_ai.request.model", self.settings.model)
            span.set_attribute("brandcheck.task", task)
            try:
                response = self.client.post(
                    f"{self.settings.base_url}/chat/completions",
                    json=payload,
                    headers={"Authorization": f"Bearer {self.settings.api_key}"},
                )
            except httpx.TransportError as e:
                raise _Retryable(
                    f"Cannot reach the model at {self.settings.base_url} ({type(e).__name__})."
                ) from e
            if response.status_code in (401, 403):
                raise ModelError("The model endpoint refused the key. Check LLM_API_KEY.")
            if response.status_code == 429 or response.status_code >= 500:
                raise _Retryable(f"The model endpoint answered with {response.status_code}.")
            if response.status_code >= 400:
                raise ModelError(
                    f"The model endpoint rejected the request ({response.status_code}). "
                    "Check LLM_BASE_URL and LLM_MODEL, and that the model supports json_schema."
                )
            try:
                data = response.json()
                content = data["choices"][0]["message"]["content"]
            except (ValueError, KeyError, IndexError, TypeError) as e:
                raise ModelError("The endpoint's answer is not in the OpenAI chat format.") from e
            usage = data.get("usage") or {}
            tokens = int(usage.get("prompt_tokens", 0)), int(usage.get("completion_tokens", 0))
            self.usage["input_tokens"] += tokens[0]
            self.usage["output_tokens"] += tokens[1]
            self.usage["requests"] += 1
            self.model_name = str(data.get("model") or self.settings.model)
            span.set_attribute("gen_ai.response.model", self.model_name)
            span.set_attribute("gen_ai.usage.input_tokens", tokens[0])
            span.set_attribute("gen_ai.usage.output_tokens", tokens[1])
            return content if isinstance(content, str) else ""


class _Retryable(Exception):
    pass


@dataclass
class RecordedModel:
    """Replays saved answers. With `live` set, it asks once and saves the answer."""

    path: Path
    live: LiveModel | None = None
    kind: Literal["live", "recorded"] = "recorded"
    entries: dict[str, dict[str, Any]] = field(default_factory=dict)
    last: dict[str, Any] | None = None
    used: set[str] = field(default_factory=set)

    def __post_init__(self) -> None:
        if self.path.exists():
            self.entries = json.loads(self.path.read_text(encoding="utf-8"))

    def describe(self) -> tuple[str | None, str | None]:
        return (self.last["model"], self.last["recorded_on"]) if self.last else (None, None)

    def ask[T: Answer](self, task: str, system: str, user: str, shape: type[T]) -> T:
        key = request_key(system, user, shape)
        if key not in self.entries:
            if not self.live:
                raise NoRecording("There is no saved model answer for this text.")
            before = dict(self.live.usage)
            answer = self.live.ask(task, system, user, shape)
            self.entries[key] = {
                "task": task,
                "model": self.live.model_name,
                "recorded_on": datetime.now(UTC).date().isoformat(),
                "input_tokens": self.live.usage["input_tokens"] - before["input_tokens"],
                "output_tokens": self.live.usage["output_tokens"] - before["output_tokens"],
                "answer": answer.model_dump(mode="json"),
            }
            self._save()
        self.used.add(key)
        self.last = self.entries[key]
        return shape.model_validate(self.last["answer"])

    def prune(self) -> None:
        """Forget answers to requests that nobody makes any more."""
        self.entries = {k: v for k, v in self.entries.items() if k in self.used}
        self._save()

    def _save(self) -> None:
        body = json.dumps(self.entries, ensure_ascii=False, indent=1)
        self.path.write_text(body + "\n", encoding="utf-8")
