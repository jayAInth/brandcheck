"""Deterministic rules. web/src/engine/matcher.ts is the same logic for the browser.

Both sides must pass fixtures/rules.json and fixtures/parity.json, so character classes are
spelled out here instead of relying on what \\s or \\w happen to mean in each language.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterator
from itertools import pairwise

from .findings import Edit, Finding
from .rules import (
    Address,
    BannedTerms,
    Brand,
    CharacterLimit,
    DeterministicRule,
    Lang,
    Naming,
    RequiredText,
    SentenceLength,
)

Span = tuple[int, int]

W = r"[\w\u0300-\u036f]"  # a letter, digit or underscore, or an accent stored separately
S = r"[ \t\n\r\u00a0\u202f]"
NS = r"[^ \t\n\r\u00a0\u202f]"
INVISIBLE = r"[\u00ad\u200b]?"  # soft hyphen and zero-width space, common in CMS text

ADDRESSES = re.compile(
    rf"https?://{NS}+|www\.{NS}+"
    rf"|{W}(?:{W}|[.+-])*@{W}(?:{W}|[.-])*"
    rf"|(?<!{W})@{W}+"
    rf"|(?<!{W}){W}(?:{W}|-)*(?:\.{W}(?:{W}|-)*)*\.(?:de|com|org|net|eu|io|example)(?!{W})(?:/{NS}*)?",
    re.IGNORECASE,
)
HASHTAGS = re.compile(rf"#{W}+")

WORDS = re.compile(rf"{W}+(?:[-'’.,:/]{W}+)*")
BLOCK_BREAK = re.compile(r"\n[ \t]*\n|\n(?=[ \t]*(?:[-*•]|#{1,6}|\d+[.)])[ \t])|(?<=\n)(?=#)")
HEADING = re.compile(r"(?<![^\n])#{1,6}[ \t][^\n]*\n")
SENTENCE_END = re.compile(rf"([.!?…]+)[\"'”“’»«)\]]*(?={S})")
LAST_TOKEN = re.compile(rf"{NS}+\Z")
SPACE = " \t\n\r\u00a0\u202f"
OPENERS = "\"'„“”‚‘»«([*_-–—"
ABBREVIATIONS = set(
    "bzw ca dr etc evtl ggf inkl max min mio mrd nr prof str tel usw vgl zzgl "
    "z.b d.h u.a i.d.r o.ä e.g i.e mr mrs ms vs approx inc ltd st".split()
)

FORMAL = re.compile(rf"(?<!{W})(?:Sie|Ihnen|Ihr(?:e[mnrs]?)?)(?!{W})")
INFORMAL = re.compile(
    rf"(?<!{W})(?:du|dich|dir|dein(?:e[mnrs]?)?|euch|euer|eure[mnrs]?)(?!{W})", re.IGNORECASE
)

GERMAN = set(
    "der die das und ist nicht mit für auf ein eine einen dein deine du sie ihr ihre wir von zu "
    "im den dem sich auch bei oder als wie nur noch ohne unter jetzt".split()
)
ENGLISH = set(
    "the and is not with for on a an your you we of to in it that or as how only still without "
    "under now are be from our this at".split()
)


def detect_language(text: str) -> Lang:
    words = [w.lower() for w in WORDS.findall(unicodedata.normalize("NFC", text))]
    german = sum(w in GERMAN for w in words) + sum(any(c in w for c in "äöüß") for w in words)
    return "de" if german > sum(w in ENGLISH for w in words) else "en"


def _char(c: str) -> str:
    if c in "-‐‑":
        return "[-\u2010\u2011]"
    if c in "'’":
        return "['’]"
    parts = unicodedata.normalize("NFD", c)
    return re.escape(c) if parts == c else f"(?:{re.escape(c)}|{re.escape(parts)})"


def phrase_pattern(text: str) -> str:
    words = [INVISIBLE.join(_char(c) for c in w) for w in text.split()]
    return f"{S}+".join(words)


def term_pattern(term: str) -> re.Pattern[str]:
    open_end = term.endswith("*")
    body = phrase_pattern(unicodedata.normalize("NFC", term.rstrip("*")))
    # "% interest" follows a digit directly, so only terms that start with a letter need an edge.
    edge = f"(?<!{W})" if term[0].isalnum() else ""
    return re.compile(edge + body + (f"{W}*" if open_end else f"(?!{W})"), re.IGNORECASE)


def name_pattern(name: str) -> re.Pattern[str]:
    """Any casing or splitting of a product name, with an optional genitive s."""
    gap = "[ \u00a0\u00ad\u200b_\u2010\u2011-]?"
    letters = [_char(c) for c in unicodedata.normalize("NFC", name) if c not in " -"]
    return re.compile(rf"(?<!{W}){gap.join(letters)}(?=s?(?!{W}))", re.IGNORECASE)


def _overlaps(a: Span, spans: list[Span]) -> bool:
    return any(a[0] < end and start < a[1] for start, end in spans)


def _spans(pattern: re.Pattern[str], text: str, skip: list[Span]) -> Iterator[Span]:
    for m in pattern.finditer(text):
        if not _overlaps(m.span(), skip):
            yield m.span()


def _starts_sentence(rest: str) -> bool:
    c = rest.lstrip(SPACE + OPENERS)[:1]
    return bool(c) and (c.isupper() or c.isdecimal())


def _is_abbreviation(before: str, lang: Lang) -> bool:
    m = LAST_TOKEN.search(before)
    token = m.group().lstrip(OPENERS).lower() if m else ""
    if token in ABBREVIATIONS or (len(token) == 1 and token.isalpha()):
        return True
    # "am 3. Mai": a short number with a full stop is an ordinal in German.
    return lang == "de" and len(token) <= 2 and token.isdecimal()


def sentences(text: str, lang: Lang) -> list[Span]:
    cuts = {0, len(text)}
    cuts.update(m.end() for m in BLOCK_BREAK.finditer(text))
    cuts.update(m.end() for m in HEADING.finditer(text))
    for m in SENTENCE_END.finditer(text):
        if not _starts_sentence(text[m.end() :]):
            continue
        if m.group(1) == "." and _is_abbreviation(text[: m.start()], lang):
            continue
        cuts.add(m.end())
    ordered = sorted(cuts)
    result = []
    for start, end in pairwise(ordered):
        while start < end and text[start] in SPACE:
            start += 1
        while end > start and text[end - 1] in SPACE:
            end -= 1
        if start < end:
            result.append((start, end))
    return result


class _Matcher:
    def __init__(self, text: str, lang: Lang) -> None:
        self.text = text
        self.lang = lang
        self.addresses = [m.span() for m in ADDRESSES.finditer(text)]
        self.hashtags = [m.span() for m in HASHTAGS.finditer(text)]
        self.sentences = sentences(text, lang)

    def run(self, rule: DeterministicRule) -> Iterator[tuple[Span, str, Edit | None]]:
        match rule:
            case BannedTerms():
                return self.banned(rule)
            case RequiredText():
                return self.required(rule)
            case Naming():
                return self.naming(rule)
            case SentenceLength():
                return self.length(rule)
            case Address():
                return self.address(rule)
            case CharacterLimit():
                return self.characters(rule)

    def banned(self, rule: BannedTerms) -> Iterator[tuple[Span, str, Edit | None]]:
        skip = self.addresses + [
            m.span() for phrase in rule.allow_in for m in term_pattern(phrase).finditer(self.text)
        ]
        for item in rule.terms:
            for start, end in _spans(term_pattern(item.term), self.text, skip):
                quote = self.text[start:end]
                if not item.use:
                    yield (start, end), f'"{quote}" is on the list of words to avoid.', None
                    continue
                new = item.use
                if quote[:1].isupper():
                    new = new[:1].upper() + new[1:]
                # An inflected match needs a person or the model to fit the ending.
                fix = (
                    None if item.term.endswith("*") else Edit(start=start, end=end, replacement=new)
                )
                yield (start, end), f'Write "{item.use}" instead of "{quote}".', fix

    def required(self, rule: RequiredText) -> Iterator[tuple[Span, str, Edit | None]]:
        if any(term_pattern(t).search(self.text) for t in rule.any_of):
            return
        triggers = [
            s for t in rule.when for s in _spans(term_pattern(t), self.text, self.addresses)
        ]
        if not triggers:
            return
        start, end = min(triggers)
        note = rule.any_of[0]
        body = self.text.rstrip(SPACE)
        gap = " " if body[-1:] in tuple(".!?…") else ". "
        yield (
            (start, end),
            f'"{self.text[start:end]}" needs this note in the same text: "{note}"',
            Edit(start=len(body), end=len(body), replacement=gap + note),
        )

    def naming(self, rule: Naming) -> Iterator[tuple[Span, str, Edit | None]]:
        taken: list[Span] = []
        for name in sorted(rule.names, key=lambda n: (-len(n), n)):
            for start, end in _spans(
                name_pattern(name), self.text, self.addresses + self.hashtags + taken
            ):
                taken.append((start, end))
                if self.text[start:end] != name:
                    yield (
                        (start, end),
                        f'The name is written "{name}".',
                        Edit(start=start, end=end, replacement=name),
                    )

    def length(self, rule: SentenceLength) -> Iterator[tuple[Span, str, Edit | None]]:
        for start, end in self.sentences:
            count = sum(1 for _ in WORDS.finditer(self.text[start:end]))
            if count > rule.max_words:
                yield (start, end), f"{count} words. The limit is {rule.max_words}.", None

    def address(self, rule: Address) -> Iterator[tuple[Span, str, Edit | None]]:
        message = f'This brand says "{rule.form}".'
        if rule.form == "Sie":
            for span in _spans(INFORMAL, self.text, self.addresses):
                yield span, message, None
            return
        # "Sie" at the start of a sentence can also mean "she" or "they". It only counts
        # when the text uses the formal address somewhere it cannot be anything else.
        found = list(_spans(FORMAL, self.text, self.addresses))
        if any(not self._at_start(start) for start, _ in found):
            for span in found:
                yield span, message, None

    def _at_start(self, position: int) -> bool:
        before = self.text[:position].rstrip(SPACE + OPENERS)
        return before.endswith(":") or any(
            start <= position and len(before) <= start for start, _ in self.sentences
        )

    def characters(self, rule: CharacterLimit) -> Iterator[tuple[Span, str, Edit | None]]:
        seen = 0
        for m in re.finditer(f"{re.escape(rule.char)}+", self.text):
            seen += len(m.group())
            if seen > rule.max:
                fix = None
                if rule.char == "!":
                    fix = Edit(start=m.start(), end=m.end(), replacement=".")
                yield m.span(), f'At most {rule.max} "{rule.char}" per text.', fix


def match_rules(text: str, brand: Brand, lang: Lang) -> list[Finding]:
    matcher = _Matcher(text, lang)
    findings = [
        Finding(
            rule_id=rule.id,
            rule_type=rule.type,
            severity=rule.severity,
            confidence="exact",
            start=start,
            end=end,
            quote=text[start:end],
            message=message,
            fix=fix,
        )
        for rule in brand.deterministic(lang)
        for (start, end), message, fix in matcher.run(rule)
    ]
    return sorted(findings, key=lambda f: (f.start, f.end, f.rule_id))
