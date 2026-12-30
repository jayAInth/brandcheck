"""Draft a message to a location. Nothing is ever sent: a person reads, edits and copies it."""

from __future__ import annotations

import re
from datetime import date

from .network import Network
from .network_run import Case, LocationView
from .rules import Lang

ISO_DAY = r"^(\d{4})-(\d\d)-(\d\d)$"

TEXTS = {
    "de": {
        "subject": "Betreff: Bitte um Prüfung, {name}, {start} bis {end}",
        "hello": "Hallo {name},",
        "intro": "in euren Texten sind uns Stellen aufgefallen, die nicht zu den Markenregeln "
        "passen. Geprüft wurden {items} Texte. Bitte schaut sie euch an.",
        "nothing": "in den {items} geprüften Texten ist derzeit nichts offen. Vielen Dank.",
        "whole": "Ganzer Text vom {day} ({channel})",
        "words": "„{quote}“ im Text vom {day} ({channel})",
        "rule": "{message}",
        "why": "Grund: {why}",
        "answer": "Antwort bis: {day}",
        "fair": "Ihr könnt jeden Punkt annehmen oder ihm mit einer Begründung widersprechen. "
        "Die Prüfung ist automatisch und kann sich irren.",
        "bye": "Viele Grüße\n[Name, Zentrale]",
    },
    "en": {
        "subject": "Subject: Please review, {name}, {start} to {end}",
        "hello": "Hello {name},",
        "intro": "some passages in your texts do not match the brand rules. We checked {items} "
        "texts. Please have a look.",
        "nothing": "nothing is open in the {items} texts we checked. Thank you.",
        "whole": "Whole text of {day} ({channel})",
        "words": "“{quote}” in the text of {day} ({channel})",
        "rule": "{message}",
        "why": "Reason: {why}",
        "answer": "Please answer by {day}",
        "fair": "You can accept each point, or dispute it and say why. "
        "The check is automatic and can be wrong.",
        "bye": "Kind regards\n[Name, head office]",
    },
}

# The messages of the code rules in German. A model already answers in the language of the text.
GERMAN: list[tuple[str, str]] = [
    (r'^"(.+)" is on the list of words to avoid\.$', "„{1}“ soll nicht verwendet werden."),
    (r'^Write "(.+)" instead of "(.+)"\.$', "Bitte „{1}“ statt „{2}“ schreiben."),
    (
        r'^"(.+)" needs this note in the same text: "(.+)"$',
        "Zu „{1}“ gehört im selben Text der Hinweis: „{2}“",
    ),
    (r'^The name is written "(.+)"\.$', "Der Name wird „{1}“ geschrieben."),
    (r"^(\d+) words\. The limit is (\d+)\.$", "{1} Wörter in einem Satz. Höchstens {2}."),
    (r'^This brand says "(.+)"\.$', "Diese Marke schreibt „{1}“."),
    (r'^At most (\d+) "(.+)" per text\.$', "Höchstens {1} „{2}“ pro Text."),
    (
        r'^The offer "(.+)" is not released for this location\.$',
        "Das Angebot „{1}“ ist für diesen Standort nicht freigegeben.",
    ),
    (r'^The offer "(.+)" ended on (\S+)\.$', "Das Angebot „{1}“ endete am {2}."),
    (r'^The offer "(.+)" starts on (\S+)\.$', "Das Angebot „{1}“ beginnt am {2}."),
    (
        r'^The offer list says (.+) for "(.+)", not (.+)\.$',
        "In der Angebotsliste steht {1} für „{2}“, nicht {3}.",
    ),
    (
        r"^(.+) is not on the current offer list\.$",
        "{1} steht nicht in der aktuellen Angebotsliste.",
    ),
    (r"^The location record says (.+)\.$", "Im Standortverzeichnis steht {1}."),
    (r"^Missing: (.+)\.$", "Es fehlt: {1}."),
]
CHANNELS: dict[str, dict[str, str]] = {
    "en": {
        "website": "Website",
        "social": "Social media",
        "offer": "Offer or ad",
        "newsletter": "Newsletter",
        "imprint": "Imprint",
        "other": "Other",
    },
    "de": {
        "website": "Website",
        "social": "Social Media",
        "offer": "Angebot oder Anzeige",
        "newsletter": "Newsletter",
        "imprint": "Impressum",
        "other": "Sonstiges",
    },
}
WORDS_DE = {
    "legal name": "Firmenname",
    "street": "Straße",
    "postcode": "Postleitzahl",
    "phone": "Telefonnummer",
    "email": "E-Mail-Adresse",
}


def in_german(message: str) -> str:
    """Unknown sentences stay as they are: better a mixed message than a missing reason."""
    # An amount can be followed by the reason, which is a sentence of its own.
    amount = re.match(r"^(.+ is not on the current offer list\.) (.+)$", message)
    if amount:
        return f"{in_german(amount.group(1))} {in_german(amount.group(2))}"
    for pattern, german in GERMAN:
        found = re.match(pattern, message, re.DOTALL)
        if found:
            values = list(found.groups())
            if pattern.startswith("^Missing"):
                values = [", ".join(WORDS_DE[w] for w in values[0].split(", "))]
            return german.format("", *(re.sub(ISO_DAY, r"\3.\2.\1", v) for v in values))
    return message


def _day(value: date, lang: Lang) -> str:
    return value.strftime("%d.%m.%Y") if lang == "de" else value.isoformat()


def reasons(network: Network, lang: Lang) -> dict[str, str]:
    added = [r for c in network.changes for r in c.add]
    rules = [*network.brand.rules, *network.rules, *added]
    return {r.id: (r.why_de if lang == "de" else None) or r.why for r in rules}


def draft_message(network: Network, view: LocationView, lang: Lang) -> str:
    """Only confirmed, open points. Disputed, waived and unconfirmed ones are left out."""
    t = TEXTS[lang]
    points = [
        c
        for c in view.cases
        if c.status.state in ("open", "accepted") and not c.status.needs_confirmation
    ]
    start, end = _day(view.period_from, lang), _day(view.period_to, lang)
    lines = [
        t["subject"].format(name=view.name, start=start, end=end),
        "",
        t["hello"].format(name=view.name),
        "",
    ]
    if not points:
        return "\n".join([*lines, t["nothing"].format(items=len(view.items)), "", t["bye"]]) + "\n"
    lines += [t["intro"].format(items=len(view.items)), ""]
    why = reasons(network, lang)
    for n, case in enumerate(points, 1):
        lines += _point(n, case, view, why.get(case.rule_id, ""), lang)
    return "\n".join([*lines, t["fair"], "", t["bye"]]) + "\n"


def _point(n: int, case: Case, view: LocationView, why: str, lang: Lang) -> list[str]:
    t = TEXTS[lang]
    item = next(i for i in view.items if i.id == case.item)
    where = t["words"] if case.quote else t["whole"]
    values = {
        "quote": case.quote,
        "day": _day(item.date, lang),
        "channel": CHANNELS[lang].get(item.channel, item.channel),
    }
    lines = [f"{n}. " + where.format(**values)]
    if item.url:
        lines.append(f"   {item.url}")
    message = in_german(case.message) if lang == "de" else case.message
    lines.append("   " + t["rule"].format(message=message))
    lines.append("   " + t["why"].format(why=why))
    if case.status.answer_by:
        lines.append("   " + t["answer"].format(day=_day(case.status.answer_by, lang)))
    return [*lines, ""]
