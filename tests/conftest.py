from __future__ import annotations

from collections.abc import Callable
from typing import Any, Literal

import pytest

from brandcheck.llm import Answer
from brandcheck.rules import Brand, bundled_brands, load_brand


class ScriptedModel:
    """Answers from a list, and remembers what it was asked."""

    kind: Literal["live", "recorded"] = "live"

    def __init__(self, *answers: dict[str, Any]) -> None:
        self.answers = list(answers)
        self.asked: list[tuple[str, str]] = []

    def describe(self) -> tuple[str | None, str | None]:
        return "scripted", None

    def ask[T: Answer](self, task: str, system: str, user: str, shape: type[T]) -> T:
        self.asked.append((task, user))
        return shape.model_validate(self.answers.pop(0))


@pytest.fixture
def scripted() -> Callable[..., ScriptedModel]:
    return ScriptedModel


@pytest.fixture
def wendelrad() -> Brand:
    return load_brand(bundled_brands()["wendelrad"])


@pytest.fixture
def perlbrack() -> Brand:
    return load_brand(bundled_brands()["perlbrack"])


@pytest.fixture(autouse=True)
def _no_model_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL", "BRANDCHECK_BRANDS"):
        monkeypatch.delenv(name, raising=False)
