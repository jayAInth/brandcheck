"""What people decided about findings. An append-only log is the state and its history."""

from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ValidationError

from .network import Deadlines
from .rules import RuleFileError, Severity

State = Literal["open", "accepted", "disputed", "fixed", "waived", "withdrawn"]
Action = Literal["found", "confirm", "accept", "dispute", "fix", "waive", "withdraw", "reopen"]

NEXT: dict[Action, State] = {
    "accept": "accepted",
    "dispute": "disputed",
    "fix": "fixed",
    "waive": "waived",
    "withdraw": "withdrawn",
    "reopen": "open",
}
ALLOWED: dict[State, set[Action]] = {
    "open": {"accept", "dispute", "fix", "waive", "withdraw"},
    "accepted": {"dispute", "fix", "waive", "withdraw"},
    "disputed": {"reopen", "waive", "withdraw"},
    "fixed": {"reopen"},
    "waived": {"reopen", "fix", "withdraw"},
    "withdrawn": {"reopen"},
}
NEEDS_REASON: set[Action] = {"dispute", "waive", "withdraw", "reopen"}


class CaseError(ValueError):
    """This action is not possible. The message is meant for the user."""


class Event(BaseModel):
    case: str
    on: date
    action: Action
    by: str
    reason: str = ""
    until: date | None = None


class Status(BaseModel):
    state: State = "open"
    # A model finding is a question to the head office until a person confirms it.
    needs_confirmation: bool = False
    answer_by: date | None = None
    overdue: bool = False
    waived_until: date | None = None
    history: list[Event] = []


def status_of(
    events: list[Event], from_model: bool, severity: Severity, days: Deadlines, today: date
) -> Status:
    """Replay the events of one case."""
    status = Status(needs_confirmation=from_model, history=events)
    start: date | None = None
    for e in events:
        if e.action == "found":
            start = None if from_model else e.on
        elif e.action == "confirm":
            status.needs_confirmation = False
            start = e.on
        else:
            status.state = NEXT[e.action]
            status.waived_until = e.until
            if e.action == "reopen" and not status.needs_confirmation:
                start = e.on  # a rejected dispute gets the full time again
    if status.state == "waived" and status.waived_until and today > status.waived_until:
        status.state = "open"
        start = status.waived_until
    if start and status.state in ("open", "accepted"):
        status.answer_by = start + timedelta(days=getattr(days, severity))
        status.overdue = today > status.answer_by
    return status


def check_action(status: Status, event: Event) -> None:
    if event.action == "found":
        raise CaseError("Only a check can record a finding.")
    if not event.by.strip():
        raise CaseError("Say who decided this.")
    if event.action in NEEDS_REASON and not event.reason.strip():
        raise CaseError(f"To {event.action} a finding, give a reason.")
    if event.action == "confirm":
        if not status.needs_confirmation:
            raise CaseError("This finding needs no confirmation.")
        if status.state != "open":
            raise CaseError(f"This finding is {status.state}.")
        return
    if status.needs_confirmation and event.action not in ("withdraw", "reopen"):
        raise CaseError("A model found this. First confirm or withdraw it.")
    if event.action not in ALLOWED[status.state]:
        raise CaseError(f"A finding that is {status.state} cannot be changed with {event.action}.")
    if (event.action == "waive") != (event.until is not None):
        raise CaseError("A waiver, and only a waiver, needs an end date.")
    if event.until and event.until <= event.on:
        raise CaseError("The end date has to be in the future.")


class CaseLog:
    """One JSON line per event. Lines are only ever added."""

    def __init__(self, path: Path | None) -> None:
        self.path = path
        self.events: dict[str, list[Event]] = {}
        if path and path.exists():
            for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                try:
                    self._remember(Event.model_validate_json(line))
                except ValidationError as e:
                    raise RuleFileError(f"{path}, line {number}: not a valid event") from e

    def _remember(self, event: Event) -> None:
        self.events.setdefault(event.case, []).append(event)

    def add(self, events: list[Event]) -> None:
        if self.path and events:
            with self.path.open("a", encoding="utf-8") as f:
                f.writelines(
                    json.dumps(e.model_dump(mode="json", exclude_defaults=True), ensure_ascii=False)
                    + "\n"
                    for e in events
                )
        for e in events:
            self._remember(e)
