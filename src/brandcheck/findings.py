"""Result types shared by the matcher, the model check and every interface."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

from .rules import Lang, Severity

# "exact" means the rule was matched by code. The other three are the model's own words,
# not probabilities: see docs/DECISIONS.md.
Confidence = Literal["exact", "high", "medium", "low"]


class Edit(BaseModel):
    """Replace text[start:end] with `replacement`. Offsets count Unicode code points."""

    start: int
    end: int
    replacement: str

    def apply(self, text: str) -> str:
        return text[: self.start] + self.replacement + text[self.end :]


class Finding(BaseModel):
    rule_id: str
    rule_type: str
    severity: Severity
    confidence: Confidence
    start: int
    end: int
    quote: str
    message: str
    fix: Edit | None = None


class JudgementRun(BaseModel):
    """How the judgement rules were checked, so that a skipped check never looks like a pass."""

    status: Literal["live", "recorded", "not_run", "no_rules"]
    model: str | None = None
    recorded_on: str | None = None
    note: str | None = None
    # Findings the model returned whose quote does not exist in the text. They are dropped.
    dropped: int = 0


class Report(BaseModel):
    brand: str
    brand_version: str
    rules_fingerprint: str
    lang: Lang
    findings: list[Finding]
    judgement: JudgementRun
    draft_rules_ignored: list[str] = []
