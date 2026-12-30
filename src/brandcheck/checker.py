"""Check one text against one brand."""

from __future__ import annotations

import re

from .findings import Finding, JudgementRun, Report
from .judge import judge
from .llm import Model, NoRecording
from .matcher import detect_language, match_rules
from .rules import Brand, Lang

_FRONT_MATTER = re.compile(r"\A---\n.*?\n---(?:\n|\Z)", re.DOTALL)
_KEPT_FIELDS = re.compile(r"^(?:title|description|summary|subtitle):[ \t]*(.*)$", re.MULTILINE)
_NOT_PROSE = re.compile(
    r"^(```|~~~).*?^\1[^\n]*$"  # fenced code
    r"|<!--.*?-->"
    r"|`[^`\n]+`"
    r"|(?<=\])\([^)\n]*\)"  # link and image targets
    r"|</?[A-Za-z][^>\n]*>",
    re.DOTALL | re.MULTILINE,
)


def _blank(text: str) -> str:
    return re.sub(r"[^\n]", " ", text)


def markdown_prose(text: str) -> str:
    """Blank out everything that is not prose. The length stays the same, so offsets stay valid."""
    front = _FRONT_MATTER.match(text)
    head, body = (front.group(), text[front.end() :]) if front else ("", text)
    kept = list(_blank(head))
    for m in _KEPT_FIELDS.finditer(head):
        kept[m.start(1) : m.end(1)] = m.group(1)
    return "".join(kept) + _NOT_PROSE.sub(lambda m: _blank(m.group()), body)


def match(text: str, brand: Brand, lang: Lang, *, markdown: bool = False) -> list[Finding]:
    found = match_rules(markdown_prose(text) if markdown else text, brand, lang)
    return [f.model_copy(update={"quote": text[f.start : f.end]}) for f in found]


def check(
    text: str,
    brand: Brand,
    *,
    lang: Lang | None = None,
    model: Model | None = None,
    markdown: bool = False,
) -> Report:
    lang = lang or detect_language(text)
    findings = match(text, brand, lang, markdown=markdown)
    if not brand.judgement(lang) or not text.strip():
        run = JudgementRun(status="no_rules")
    elif model is None:
        run = JudgementRun(status="not_run", note="No model is configured.")
    else:
        try:
            judged, dropped = judge(text, brand, lang, model)
            name, day = model.describe()
            findings += judged
            run = JudgementRun(status=model.kind, model=name, recorded_on=day, dropped=dropped)
        except NoRecording as e:
            run = JudgementRun(status="not_run", note=str(e))
    return Report(
        brand=brand.id,
        brand_version=brand.version,
        rules_fingerprint=brand.fingerprint,
        lang=lang,
        findings=sorted(findings, key=lambda f: (f.start, f.end, f.rule_id)),
        judgement=run,
        draft_rules_ignored=brand.drafts,
    )
