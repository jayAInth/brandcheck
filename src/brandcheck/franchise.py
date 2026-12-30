"""Rules that need the location record or the offer list.

web/src/engine/franchise.ts is the same logic. fixtures/network.json keeps the two together.
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from datetime import date

from .findings import Finding
from .matcher import WORDS, S, Span, W, match_rules, phrase_pattern, sentences, term_pattern
from .network import (
    ContactRule,
    Location,
    LocationNameRule,
    Network,
    Offer,
    OffersRule,
    RequiredDetailsRule,
    split_street,
)
from .rules import Lang

NUMBER = r"\d+(?:[.,]\d+)*"
CURRENCY = r"(?:€|EUR|Euros?)"
GAP = "[ \u00a0\u202f]?"
PRICE = re.compile(
    rf"(?<![\d.,])({NUMBER})(?:,[-–])?{GAP}{CURRENCY}(?!{W})|€{GAP}({NUMBER})", re.IGNORECASE
)
PERCENT = re.compile(rf"(?<![\d.,])({NUMBER}){GAP}(?:%|Prozent|percent)", re.IGNORECASE)
DATE = r"\d\d[-/ ]\d\d[-/ ]\d{4}(?!\d)"  # 01-05-2026 also starts with a zero
PHONE = re.compile(rf"(?<!{W})(?!{DATE})(?:\+|\(?0)[\d ()/\u00a0-]{{5,}}\d(?!{W})")
EMAIL = re.compile(rf"{W}(?:{W}|[.+-])*@{W}(?:{W}|[.-])*{W}")

POSTCODE = re.compile(r"[0-9]{4,5}")

Hit = tuple[Span, str]
ONCE_PER_TEXT = {"address", "character_limit"}


def to_cents(number: str) -> int:
    """ "1.299,00", "1,299.00" and "89" -> cents. One or two last digits are decimals."""
    whole, decimals = number, ""
    m = re.search(r"[.,](\d{1,2})$", number)
    if m:
        whole, decimals = number[: m.start()], m.group(1)
    return int(re.sub(r"[.,]", "", whole)) * 100 + int(decimals.ljust(2, "0") or 0)


def show(cents: int) -> str:
    return f"{cents // 100}" if cents % 100 == 0 else f"{cents / 100:.2f}"


def normal_phone(value: str) -> str:
    """Digits only, national form: "+49 (0)40 1" and "0049 40 1" -> "0401"."""
    digits = re.sub(r"\D", "", value)
    if value.lstrip("(").startswith("+49"):
        digits = "0" + digits[2:]
    elif digits.startswith("0049"):
        digits = "0" + digits[4:]
    return re.sub(r"^0+", "0", digits)


def same_phone(a: str, b: str) -> bool:
    """Both normalised. "+44 20 7946 0000" and "020 7946 0000" are the same line."""
    short, long = sorted((a.lstrip("0"), b.lstrip("0")), key=len)
    return short == long or (
        len(short) >= 7 and 1 <= len(long) - len(short) <= 3 and long.endswith(short)
    )


class _Item:
    def __init__(self, text: str, lang: Lang, on: date, place: Location, network: Network) -> None:
        self.text = text
        self.lang = lang
        self.on = on
        self.place = place
        self.network = network

    def offers(self, rule: OffersRule) -> Iterator[Hit]:
        offers = [(o, [term_pattern(t) for t in o.terms]) for o in self.network.offers]
        price_words = [term_pattern(w) for w in rule.price_words]
        discount_words = [term_pattern(w) for w in rule.discount_words]
        for start, end in sentences(self.text, self.lang):
            part = self.text[start:end]
            named: list[tuple[Offer, Span]] = []
            for offer, patterns in offers:
                spans = [m.span() for p in patterns if (m := p.search(part))]
                if spans:
                    named.append((offer, min(spans)))
            bad = [(o, s, why) for o, s in named if (why := self._not_now(o))]
            for _, span, why in bad:
                yield (start + span[0], start + span[1]), why
            if bad:
                continue  # its price is wrong for the same reason
            known = [o for o, _ in named]
            if known or any(p.search(part) for p in price_words):
                yield from self._amounts(part, start, PRICE, "prices", known)
            if any(p.search(part) for p in discount_words):
                yield from self._amounts(part, start, PERCENT, "discounts", known)

    def _not_now(self, offer: Offer) -> str | None:
        if not offer.released_for(self.place):
            return f'The offer "{offer.name}" is not released for this location.'
        if offer.valid_to and self.on > offer.valid_to:
            return f'The offer "{offer.name}" ended on {offer.valid_to.isoformat()}.'
        if self.on < offer.valid_from:
            return f'The offer "{offer.name}" starts on {offer.valid_from.isoformat()}.'
        return None

    def _amounts(
        self, part: str, start: int, pattern: re.Pattern[str], kind: str, known: list[Offer]
    ) -> Iterator[Hit]:
        def values(offers: list[Offer]) -> set[int]:
            return {round(v * 100) for o in offers for v in getattr(o, kind)}

        current = [o for o in self.network.offers if self._not_now(o) is None]
        allowed = values(known) or values(current)
        for m in pattern.finditer(part):
            cents = to_cents(next(g for g in m.groups() if g))
            if cents in allowed:
                continue
            quote = m.group()
            span = start + m.start(), start + m.end()
            if values(known):
                names = " and ".join(f'"{o.name}"' for o in known)
                right = ", ".join(show(v) for v in sorted(allowed))
                yield span, f"The offer list says {right} for {names}, not {quote}."
                continue
            old = next((o for o in self.network.offers if cents in values([o])), None)
            reason = self._not_now(old) if old else None
            yield span, f"{quote} is not on the current offer list." + (f" {reason}" * bool(reason))

    def contact(self, _: ContactRule) -> Iterator[Hit]:
        """Compares with what the record says. An empty field in the record says nothing."""
        place, shared = self.place, self.network.shared_contacts
        phones = {normal_phone(p) for p in [*place.phones, *shared.phones]}
        for m in PHONE.finditer(self.text) if place.phones else ():
            number = normal_phone(m.group())
            if len(number) >= 7 and not any(same_phone(number, p) for p in phones):
                yield m.span(), f"The location record says {place.phones[0]}."
        emails = {e.lower() for e in [*place.emails, *shared.emails]}
        for m in EMAIL.finditer(self.text) if place.emails else ():
            if m.group().lower() not in emails:
                yield m.span(), f"The location record says {place.emails[0]}."
        street, number = split_street(place.street)
        if number:
            pattern = re.compile(
                rf"(?<!{W}){phrase_pattern(street)}{S}+(\d+{GAP}[a-z]?)(?!{W})", re.I
            )
            for m in pattern.finditer(self.text):
                if re.sub("[ \u00a0\u202f]", "", m.group(1)).lower() != number:
                    yield m.span(), f"The location record says {place.street}."
        if place.city.strip() and POSTCODE.fullmatch(place.postcode):
            city = re.compile(rf"(?<!{W})(\d{{4,5}}){S}+{phrase_pattern(place.city)}(?!{W})", re.I)
            for m in city.finditer(self.text):
                if m.group(1) != place.postcode:
                    yield m.span(), f"The location record says {place.postcode} {place.city}."

    def details(self, rule: RequiredDetailsRule) -> Iterator[Hit]:
        """Only whether a detail is there. Whether it is right is the contact rule's job."""
        place = self.place
        street = split_street(place.street)[0]
        numeric = not place.postcode or POSTCODE.fullmatch(place.postcode)
        there = {
            # Without an entry in the record there is nothing to look for.
            "legal_name": not place.legal_name or term_pattern(place.legal_name).search(self.text),
            "street": not street or term_pattern(street).search(self.text),
            "postcode": (
                re.search(rf"(?<!{W})\d{{4,5}}(?!{W})", self.text)
                if numeric
                else term_pattern(place.postcode).search(self.text)
            ),
            "phone": PHONE.search(self.text),
            "email": EMAIL.search(self.text),
        }
        missing = [d.replace("_", " ") for d in rule.details if not there[d]]
        if missing:
            yield (0, 0), f"Missing: {', '.join(missing)}."


def match_item(
    text: str, lang: Lang, on: date, channel: str, place: Location, network: Network
) -> list[Finding]:
    """Everything code can say about one text of one location."""
    findings = match_rules(text, network.brand_for(place, on), lang)
    names = [f for f in findings if f.rule_type == "naming"]
    # "wendelrad husum" breaks the brand name and the shop name. One finding is enough.
    findings = [
        f
        for f in findings
        if f.rule_type != "naming"
        or not any(
            n is not f and n.start <= f.start and f.end <= n.end and len(n.quote) > len(f.quote)
            for n in names
        )
    ]
    # "Sie" three times in one text is one mistake and should be one decision.
    findings = [
        f
        for n, f in enumerate(findings)
        if f.rule_type not in ONCE_PER_TEXT or f.rule_id not in {g.rule_id for g in findings[:n]}
    ]
    item = _Item(text, lang, on, place, network)
    for rule in network.rules:
        if rule.channels is not None and channel not in rule.channels:
            continue
        match rule:
            case OffersRule():
                hits = item.offers(rule)
            case ContactRule():
                hits = item.contact(rule)
            case RequiredDetailsRule():
                hits = item.details(rule)
            case LocationNameRule():  # already part of the location's brand rules
                continue
        findings += [
            Finding(
                rule_id=rule.id,
                rule_type=rule.type,
                severity=rule.severity,
                confidence="exact",
                start=start,
                end=end,
                quote=text[start:end],
                message=message,
            )
            for (start, end), message in hits
        ]
    return sorted(findings, key=lambda f: (f.start, f.end, f.rule_id))


def count_words(text: str) -> int:
    return sum(1 for _ in WORDS.finditer(text))
