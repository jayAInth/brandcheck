"""A franchise network: one brand, many locations, and who may change which rule."""

from __future__ import annotations

import hashlib
import json
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Any, Literal

import yaml
from pydantic import AfterValidator, Field, TypeAdapter, ValidationError, model_validator

from .rules import (
    BannedTerm,
    BannedTerms,
    Brand,
    Lang,
    Naming,
    NonEmpty,
    Phrase,
    ProperName,
    Rule,
    RuleFileError,
    Severity,
    Slug,
    Strict,
    load_brand,
)

SEVERITIES: list[Severity] = ["info", "warning", "error"]


class Page(Strict):
    url: NonEmpty
    channel: Slug


class Location(Strict):
    """Only id and name are needed. What the record does not say is not compared."""

    id: Slug
    name: ProperName
    region: Slug = "all"
    lang: Lang = "de"
    channels: list[Slug] = []
    legal_name: str = ""
    street: str = ""
    postcode: str = ""
    city: str = ""
    phones: list[NonEmpty] = []
    emails: list[NonEmpty] = []
    former_names: list[Phrase] = []
    pages: list[Page] = []


class Target(Strict):
    """Exactly one of the two."""

    region: Slug | None = None
    location: Slug | None = None

    @model_validator(mode="after")
    def _one(self) -> Target:
        if (self.region is None) == (self.location is None):
            raise ValueError("name either a region or a location")
        return self

    def covers(self, place: Location) -> bool:
        return self.region == place.region if self.region else self.location == place.id

    def __str__(self) -> str:
        return f"region {self.region}" if self.region else f"location {self.location}"


class OfferScope(Strict):
    regions: list[Slug] = []
    locations: list[Slug] = []


def _plain_price(value: float) -> float:
    if value <= 0 or round(value * 100) != round(value * 100, 6):
        raise ValueError("a price is above 0 and has at most two decimals")
    return value


Price = Annotated[float, AfterValidator(_plain_price)]


class Offer(Strict):
    id: Slug
    name: NonEmpty
    terms: list[Phrase] = Field(min_length=1)
    prices: list[Price] = []
    discounts: list[Price] = []
    valid_from: date
    valid_to: date | None = None
    only_for: OfferScope | None = None

    @model_validator(mode="after")
    def _dates(self) -> Offer:
        if self.valid_to and self.valid_to < self.valid_from:
            raise ValueError("valid_to is before valid_from")
        return self

    def released_for(self, place: Location) -> bool:
        scope = self.only_for
        return scope is None or place.region in scope.regions or place.id in scope.locations


class NetworkRuleBase(Strict):
    id: Slug
    severity: Severity = "error"
    why: NonEmpty
    why_de: NonEmpty | None = None
    channels: list[Slug] | None = None  # None means every channel


class OffersRule(NetworkRuleBase):
    type: Literal["offers"]
    price_words: list[Phrase] = []
    discount_words: list[Phrase] = []


class ContactRule(NetworkRuleBase):
    type: Literal["contact"]


class LocationNameRule(NetworkRuleBase):
    type: Literal["location_name"]


Detail = Literal["legal_name", "street", "postcode", "phone", "email"]


class RequiredDetailsRule(NetworkRuleBase):
    type: Literal["required_details"]
    details: list[Detail] = Field(min_length=1)


NetworkRule = Annotated[
    OffersRule | ContactRule | LocationNameRule | RequiredDetailsRule, Field(discriminator="type")
]


class Settings(Strict):
    """What can be changed about one rule. Everything else is a new rule under `add`."""

    max_words: int | None = None
    max: int | None = None
    any_of: list[Phrase] | None = None
    allow_in: list[Phrase] | None = None
    severity: Severity | None = None
    off: bool = False


class Adjustment(Strict):
    rule: Slug
    set: Settings
    reason: NonEmpty
    approved_by: NonEmpty
    until: date | None = None


class Change(Strict):
    target: Target = Field(alias="for")
    add: list[Rule] = []
    adjust: list[Adjustment] = []


class StatusRule(Strict):
    min_items: int = Field(default=5, ge=1)
    min_words: int = Field(default=60, ge=0)
    frequent_above: float = Field(default=0.2, gt=0, lt=1)


class Deadlines(Strict):
    error: int = Field(default=14, ge=1)
    warning: int = Field(default=30, ge=1)
    info: int = Field(default=60, ge=1)


class NetworkSettings(Strict):
    answer_within_days: Deadlines = Deadlines()
    status: StatusRule = StatusRule()


class SharedContacts(Strict):
    phones: list[NonEmpty] = []
    emails: list[NonEmpty] = []


_RULE: TypeAdapter[Rule] = TypeAdapter(Rule)


def _apply(rule: Rule, settings: Settings) -> Rule | None:
    """The rule with new settings, or None if it is switched off."""
    if settings.off:
        return None
    changes = settings.model_dump(exclude_none=True, exclude={"off"})
    foreign = sorted(k for k in changes if k not in type(rule).model_fields)
    if foreign:
        raise ValueError(f"rule {rule.id} ({rule.type}) has no setting {', '.join(foreign)}")
    return _RULE.validate_python(rule.model_dump() | changes)


def loosened(old: Rule, new: Rule | None) -> list[str]:
    """In which ways the new rule lets more through than the old one."""
    if new is None:
        return ["off"]
    ways = []
    if SEVERITIES.index(new.severity) < SEVERITIES.index(old.severity):
        ways.append("severity")
    for limit in ("max_words", "max"):
        if getattr(new, limit, 0) > getattr(old, limit, 0):
            ways.append(limit)
    for words in ("any_of", "allow_in"):
        if set(getattr(new, words, [])) - set(getattr(old, words, [])):
            ways.append(words)
    return ways


class Network(Strict):
    schema_version: Literal[1]
    id: Slug
    name: NonEmpty
    brand: Brand
    settings: NetworkSettings = NetworkSettings()
    channels: list[Slug] = Field(min_length=1)
    shared_contacts: SharedContacts = SharedContacts()
    rules: list[NetworkRule] = []
    offers: list[Offer] = []
    changes: list[Change] = []
    locations: list[Location] = Field(min_length=1)

    @model_validator(mode="after")
    def _consistent(self) -> Network:
        errors: list[str] = []

        def once(what: str, ids: list[str]) -> None:
            errors.extend(f"{what} {i} is used twice" for i in sorted(set(ids)) if ids.count(i) > 1)

        once("location", [p.id for p in self.locations])
        once("offer", [o.id for o in self.offers])
        office = [r.id for r in self.brand.rules] + [r.id for r in self.rules]
        once("rule", office)
        regions, ids = {p.region for p in self.locations}, {p.id for p in self.locations}
        for place in self.locations:
            unknown = {*place.channels, *(p.channel for p in place.pages)} - set(self.channels)
            errors.extend(f"location {place.id}: unknown channel {c}" for c in sorted(unknown))
        for rule in self.rules:
            for c in set(rule.channels or []) - set(self.channels):
                errors.append(f"rule {rule.id}: unknown channel {c}")
        for offer in self.offers:
            scope = offer.only_for or OfferScope()
            for x in (set(scope.regions) - regions) | (set(scope.locations) - ids):
                errors.append(f"offer {offer.id}: unknown region or location {x}")
        for change in self.changes:
            if not any(change.target.covers(p) for p in self.locations):
                errors.append(f"changes: unknown {change.target}")
            for added in change.add:
                if added.id in office:
                    errors.append(f"{change.target}: rule {added.id} belongs to the head office")
            for adjustment in change.adjust:
                errors.extend(self._adjustment_errors(change.target, adjustment))
        for place in self.locations:
            mine = [c for c in self.changes if c.target.covers(place)]
            once(f"location {place.id}: added rule", [r.id for c in mine for r in c.add])
            once(f"location {place.id}: change of rule", [a.rule for c in mine for a in c.adjust])
        if errors:
            raise ValueError("; ".join(errors))
        return self

    def _adjustment_errors(self, target: Target, adjustment: Adjustment) -> list[str]:
        rule = next((r for r in self.brand.rules if r.id == adjustment.rule), None)
        if rule is None:
            return [f"{target}: the brand has no rule {adjustment.rule}"]
        try:
            ways = loosened(rule, _apply(rule, adjustment.set))
        except (ValueError, ValidationError) as e:
            return [f"{target}: {e}"]
        if ways and not rule.adjustable:
            return [
                f"{target} loosens {rule.id} ({', '.join(ways)}), "
                "but the head office did not mark that rule as adjustable"
            ]
        return []

    def location(self, location_id: str) -> Location | None:
        return next((p for p in self.locations if p.id == location_id), None)

    def brand_for(self, place: Location, on: date) -> Brand:
        """The brand rules that apply to one location on one day."""
        rules: list[Rule] = []
        mine = [c for c in self.changes if c.target.covers(place)]
        current = {a.rule: a for c in mine for a in c.adjust if a.until is None or on <= a.until}
        for rule in self.brand.rules:
            changed = _apply(rule, current[rule.id].set) if rule.id in current else rule
            if changed is not None:
                rules.append(changed)
        rules += [r for c in mine for r in c.add]
        for own in self.rules:
            if isinstance(own, LocationNameRule):
                rules += _name_rules(own, place)
        return self.brand.model_copy(update={"rules": rules})

    @property
    def fingerprint(self) -> str:
        """Changes with every rule, but not with offers or locations, which change all the time."""
        parts = self.model_dump(mode="json", include={"brand", "rules", "changes"})
        body = json.dumps(parts, sort_keys=True, ensure_ascii=False)
        return hashlib.sha256(body.encode()).hexdigest()[:12]


def _name_rules(own: LocationNameRule, place: Location) -> list[Rule]:
    """Only the location's own name, so that its report does not mention its neighbours."""
    rules: list[Rule] = [
        Naming(
            id=own.id,
            type="naming",
            severity=own.severity,
            why=own.why,
            why_de=own.why_de,
            names=[place.name],
        )
    ]
    if place.former_names:
        old = [BannedTerm(term=n, use=place.name) for n in place.former_names]
        rules.append(
            BannedTerms(
                id=own.id,
                type="banned_terms",
                severity=own.severity,
                why=own.why,
                why_de=own.why_de,
                terms=old,
            )
        )
    return rules


# The set-up file of the website also holds texts and decisions. They are not part of the rules.
SITE_KEYS = ("texts", "decisions", "tone")


def load_network(source: Path) -> Network:
    """A folder with network.yml and a brand file next to it, or one file that holds both."""
    path = source / "network.yml" if source.is_dir() else source
    try:
        raw = path.read_text(encoding="utf-8")
        # JSON writes an emoji as two escapes, which a YAML reader does not join.
        data: Any = json.loads(raw) if path.suffix == ".json" else yaml.safe_load(raw)
    except (OSError, UnicodeDecodeError) as e:
        raise RuleFileError(f"Cannot read {path}") from e
    except (yaml.YAMLError, json.JSONDecodeError) as e:
        raise RuleFileError(f"{path} is not valid YAML or JSON: {e}") from e
    brand = data.get("brand") if isinstance(data, dict) else None
    if not isinstance(brand, str | dict):
        raise RuleFileError(f"{path}: 'brand' has to be the path of a brand file, or the brand")
    if isinstance(brand, str):
        data["brand"] = load_brand((path.parent / brand).resolve())
    data = {k: v for k, v in data.items() if k not in SITE_KEYS}
    try:
        return Network.model_validate(data)
    except ValidationError as e:
        lines = [
            f"  {'.'.join(map(str, err['loc'])) or 'network'}: "
            + err["msg"].removeprefix("Value error, ").replace("; ", "\n  ")
            for err in e.errors()
        ]
        raise RuleFileError(f"{path} has problems:\n" + "\n".join(lines)) from e


@lru_cache(maxsize=4096)
def split_street(street: str) -> tuple[str, str]:
    """ "Musterkai 3a" -> ("Musterkai", "3a")"""
    name, _, number = street.rpartition(" ")
    return (name, number.lower()) if name and number[:1].isdigit() else (street, "")
