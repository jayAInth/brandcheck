"""Shared by the two command line modules."""

from __future__ import annotations

from enum import StrEnum

import typer

from .llm import LiveModel, ModelError, Settings

NO_MODEL = (
    "This needs a model. Set LLM_BASE_URL, LLM_API_KEY and LLM_MODEL (see .env.example). "
    "Word, name, note and length rules work without one: brandcheck check"
)


class Format(StrEnum):
    text = "text"
    json = "json"
    github = "github"


class Language(StrEnum):
    auto = "auto"
    de = "de"
    en = "en"


def fail(message: str) -> typer.Exit:
    typer.secho(message, err=True, fg="red")
    return typer.Exit(2)


def live_model(required: bool) -> LiveModel | None:
    try:
        settings = Settings.from_env()
    except ModelError as e:
        raise fail(str(e)) from e
    if settings is None:
        if required:
            raise fail(NO_MODEL)
        return None
    return LiveModel(settings)
