"""The rule file: what a brand may contain and how it is loaded."""

from __future__ import annotations

import hashlib
import json
from datetime import date
from pathlib import Path
from typing import Annotated, Literal

import yaml
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, ValidationError, model_validator

Lang = Literal["de", "en"]
Severity = Literal["error", "warning", "info"]
Slug = Annotated[str, Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")]
NonEmpty = Annotated[str, Field(min_length=1)]


def _not_only_wildcards(value: str) -> str:
    # "*" or a space alone would match nothing, at every position of the text.
    if not value.replace("*", "").strip():
        raise ValueError("needs at least one character besides * and spaces")
    return value


def _has_letter(value: str) -> str:
    if not any(c.isalnum() for c in value):
        raise ValueError("needs at least one letter or digit")
    return value


# Words from a rule file end up in a pattern. They are escaped, and their length is limited.
Phrase = Annotated[str, Field(min_length=1, max_length=500), AfterValidator(_not_only_wildcards)]
ProperName = Annotated[str, Field(min_length=1, max_length=200), AfterValidator(_has_letter)]


class RuleFileError(Exception):
    """The rule file is missing or invalid. The message is meant for the user."""


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Approval(Strict):
    status: Literal["draft", "approved"]
    by: str | None = None
    on: date | None = None
    source_quote: str | None = None


class RuleBase(Strict):
    id: Slug
    severity: Severity = "warning"
    lang: list[Lang] = Field(default=["de", "en"], min_length=1)
    why: NonEmpty
    why_de: NonEmpty | None = None  # for messages to German-speaking locations
    # In a franchise network, a region or location may loosen a rule only if this is set.
    adjustable: bool = False
    # Rules written by hand carry no approval block. Imported rules always do.
    approval: Approval | None = None

    @property
    def active(self) -> bool:
        return self.approval is None or self.approval.status == "approved"


class BannedTerm(Strict):
    """A trailing * also matches endings: "revolutionär*" matches "revolutionäre"."""

    term: Phrase
    use: str | None = None


class BannedTerms(RuleBase):
    type: Literal["banned_terms"]
    terms: list[BannedTerm] = Field(min_length=1)
    allow_in: list[Phrase] = []


class RequiredText(RuleBase):
    """If one of `when` appears, one of `any_of` must appear somewhere in the text."""

    type: Literal["required_text"]
    when: list[Phrase] = Field(min_length=1)
    any_of: list[Phrase] = Field(min_length=1)


class Naming(RuleBase):
    type: Literal["naming"]
    names: list[ProperName] = Field(min_length=1)


class SentenceLength(RuleBase):
    type: Literal["sentence_length"]
    max_words: int = Field(gt=0)


class Address(RuleBase):
    type: Literal["address"]
    form: Literal["du", "Sie"]
    lang: list[Lang] = ["de"]


class CharacterLimit(RuleBase):
    type: Literal["character_limit"]
    char: str = Field(min_length=1, max_length=1)
    max: int = Field(ge=0)


class Judgement(RuleBase):
    """A rule that needs reading, not matching. Checked by a model."""

    type: Literal["judgement"]
    rule: NonEmpty
    breaks: list[NonEmpty] = []
    fine: list[NonEmpty] = []


DeterministicRule = BannedTerms | RequiredText | Naming | SentenceLength | Address | CharacterLimit
Rule = Annotated[DeterministicRule | Judgement, Field(discriminator="type")]


class Brand(Strict):
    schema_version: Literal[1]
    id: Slug
    name: NonEmpty
    version: str = Field(pattern=r"^\d+\.\d+\.\d+$")
    about: str = ""
    protected_names: list[NonEmpty] = []
    rules: list[Rule] = []

    @model_validator(mode="after")
    def _unique_ids(self) -> Brand:
        ids = [r.id for r in self.rules]
        doubled = sorted({i for i in ids if ids.count(i) > 1})
        if doubled:
            raise ValueError(f"rule ids used twice: {', '.join(doubled)}")
        return self

    @property
    def fingerprint(self) -> str:
        """Changes whenever a rule changes, even if someone forgets to raise the version."""
        body = json.dumps(self.model_dump(mode="json"), sort_keys=True, ensure_ascii=False)
        return hashlib.sha256(body.encode()).hexdigest()[:12]

    def deterministic(self, lang: Lang) -> list[DeterministicRule]:
        return [
            r for r in self.rules if not isinstance(r, Judgement) and r.active and lang in r.lang
        ]

    def judgement(self, lang: Lang) -> list[Judgement]:
        return [r for r in self.rules if isinstance(r, Judgement) and r.active and lang in r.lang]

    def rule(self, rule_id: str) -> DeterministicRule | Judgement:
        return next(r for r in self.rules if r.id == rule_id)

    @property
    def drafts(self) -> list[str]:
        return [r.id for r in self.rules if not r.active]


def parse_brand(raw: str, origin: str = "rule file") -> Brand:
    try:
        brand = Brand.model_validate(yaml.safe_load(raw))
    except yaml.YAMLError as e:
        raise RuleFileError(f"{origin} is not valid YAML: {e}") from e
    except ValidationError as e:
        lines = [f"  {'.'.join(map(str, err['loc']))}: {err['msg']}" for err in e.errors()]
        raise RuleFileError(f"{origin} has problems:\n" + "\n".join(lines)) from e
    if not brand.rules:
        raise RuleFileError(f"{origin} has no rules.")
    return brand


def load_brand(path: Path) -> Brand:
    try:
        raw = path.read_text(encoding="utf-8")
    except OSError as e:
        raise RuleFileError(f"Cannot read rule file {path}: {e.strerror}") from e
    except UnicodeDecodeError as e:
        raise RuleFileError(f"Rule file {path} is not UTF-8 text") from e
    return parse_brand(raw, str(path))


def dump_brand(brand: Brand) -> str:
    data = brand.model_dump(mode="json", exclude_defaults=True, exclude_none=True)
    return yaml.safe_dump(data, sort_keys=False, allow_unicode=True, width=96)


def data_dir() -> Path:
    """Bundled brands and examples: inside the package when installed, the repo otherwise."""
    packaged = Path(__file__).parent / "_data"
    return packaged if packaged.is_dir() else Path(__file__).parents[2]


def bundled_brands() -> dict[str, Path]:
    return {p.stem: p for p in sorted((data_dir() / "brands").glob("*.yml"))}


def resolve_brand(name_or_path: str) -> Brand:
    known = bundled_brands()
    if name_or_path in known:
        return load_brand(known[name_or_path])
    path = Path(name_or_path)
    if path.suffix not in {".yml", ".yaml"}:
        raise RuleFileError(
            f"Unknown brand '{name_or_path}'. Give a path to a .yml rule file "
            f"or one of the bundled examples: {', '.join(known)}"
        )
    return load_brand(path)
