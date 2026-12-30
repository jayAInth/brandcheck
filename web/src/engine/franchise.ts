/** Rules that need the location record or the offer list. Same logic as franchise.py. */
import { matchRules, phrase, S, sentences, type Span, spans, term, W, WORDS } from "./matcher";
import { brandFor } from "./local";
import type { Finding, Lang, Location, Network, NetworkRule, Offer } from "./types";

const NUMBER = "\\d+(?:[.,]\\d+)*";
const GAP = "[ \\u00a0\\u202f]?";
const CURRENCY = "(?:€|EUR|Euros?)";
const PRICE = new RegExp(
  `(?<![\\d.,])(${NUMBER})(?:,[\\-–])?${GAP}${CURRENCY}(?!${W})|€${GAP}(${NUMBER})`,
  "giu",
);
const PERCENT = new RegExp(`(?<![\\d.,])(${NUMBER})${GAP}(?:%|Prozent|percent)`, "giu");
const DATE = "\\d\\d[\\-/ ]\\d\\d[\\-/ ]\\d{4}(?!\\d)";
const PHONE = new RegExp(
  `(?<!${W})(?!${DATE})(?:\\+|\\(?0)[\\d ()/\\u00a0\\-]{5,}\\d(?!${W})`,
  "gu",
);
const EMAIL = new RegExp(`${W}(?:${W}|[.+\\-])*@${W}(?:${W}|[.\\-])*${W}`, "gu");
const POSTCODE = /^[0-9]{4,5}$/;
const ONCE_PER_TEXT = new Set(["address", "character_limit"]);

type Hit = [Span, string];

export function toCents(value: string): number {
  const m = /[.,](\d{1,2})$/.exec(value);
  const whole = m ? value.slice(0, m.index) : value;
  return Number(whole.replace(/[.,]/g, "")) * 100 + Number((m?.[1] ?? "0").padEnd(2, "0"));
}

const show = (cents: number) => (cents % 100 === 0 ? `${cents / 100}` : (cents / 100).toFixed(2));

export function normalPhone(value: string): string {
  let digits = value.replace(/\D/g, "");
  if (value.replace(/^\(+/, "").startsWith("+49")) digits = "0" + digits.slice(2);
  else if (digits.startsWith("0049")) digits = "0" + digits.slice(4);
  return digits.replace(/^0+/, "0");
}

/** Both normalised. "+44 20 7946 0000" and "020 7946 0000" are the same line. */
export function samePhone(a: string, b: string): boolean {
  const [short, long] = [a, b]
    .map((n) => n.replace(/^0+/, ""))
    .sort((x, y) => x.length - y.length) as [string, string];
  const more = long.length - short.length;
  return short === long || (short.length >= 7 && more >= 1 && more <= 3 && long.endsWith(short));
}

export function splitStreet(street: string): [string, string] {
  const at = street.lastIndexOf(" ");
  const number = street.slice(at + 1);
  return at > 0 && /^\d/.test(number) ? [street.slice(0, at), number.toLowerCase()] : [street, ""];
}

const has = (pattern: RegExp, text: string) => spans(pattern, text).length > 0;

function notNow(offer: Offer, on: string, place: Location): string | null {
  const scope = offer.only_for;
  const released =
    !scope || scope.regions.includes(place.region) || scope.locations.includes(place.id);
  if (!released) return `The offer "${offer.name}" is not released for this location.`;
  if (offer.valid_to && on > offer.valid_to) {
    return `The offer "${offer.name}" ended on ${offer.valid_to}.`;
  }
  if (on < offer.valid_from) return `The offer "${offer.name}" starts on ${offer.valid_from}.`;
  return null;
}

function offerHits(
  rule: Extract<NetworkRule, { type: "offers" }>,
  text: string,
  lang: Lang,
  on: string,
  place: Location,
  network: Network,
): Hit[] {
  const hits: Hit[] = [];
  const values = (offers: Offer[], kind: "prices" | "discounts") =>
    new Set(offers.flatMap((o) => o[kind].map((v) => Math.round(v * 100))));
  const current = network.offers.filter((o) => notNow(o, on, place) === null);

  const amounts = (part: string, start: number, kind: "prices" | "discounts", known: Offer[]) => {
    const listed = values(known, kind);
    const allowed = listed.size ? listed : values(current, kind);
    for (const m of part.matchAll(kind === "prices" ? PRICE : PERCENT)) {
      const cents = toCents((m[1] ?? m[2])!);
      if (allowed.has(cents)) continue;
      const quote = m[0];
      const span: Span = [start + m.index, start + m.index + quote.length];
      if (listed.size) {
        const names = known.map((o) => `"${o.name}"`).join(" and ");
        const right = [...allowed]
          .sort((a, b) => a - b)
          .map(show)
          .join(", ");
        hits.push([span, `The offer list says ${right} for ${names}, not ${quote}.`]);
        continue;
      }
      const old = network.offers.find((o) => values([o], kind).has(cents));
      const reason = old ? notNow(old, on, place) : null;
      const message = `${quote} is not on the current offer list.`;
      hits.push([span, reason ? `${message} ${reason}` : message]);
    }
  };

  for (const [start, end] of sentences(text, lang)) {
    const part = text.slice(start, end);
    const named = network.offers.flatMap((offer) => {
      const first = offer.terms
        .flatMap((t) => spans(term(t), part).slice(0, 1))
        .sort((a, b) => a[0] - b[0] || a[1] - b[1])[0];
      return first ? [{ offer, span: first, why: notNow(offer, on, place) }] : [];
    });
    const bad = named.filter((n) => n.why);
    for (const { span, why } of bad) hits.push([[start + span[0], start + span[1]], why!]);
    if (bad.length) continue;
    const known = named.map((n) => n.offer);
    if (known.length || rule.price_words.some((w) => has(term(w), part))) {
      amounts(part, start, "prices", known);
    }
    if (rule.discount_words.some((w) => has(term(w), part))) {
      amounts(part, start, "discounts", known);
    }
  }
  return hits;
}

/** Compares with what the record says. An empty field in the record says nothing. */
function contactHits(text: string, place: Location, network: Network): Hit[] {
  const hits: Hit[] = [];
  const says = (value: string) => `The location record says ${value}.`;
  const [phone] = place.phones;
  const [email] = place.emails;
  if (phone !== undefined) {
    const known = [...place.phones, ...network.shared_contacts.phones].map(normalPhone);
    for (const span of spans(PHONE, text)) {
      const number = normalPhone(text.slice(...span));
      if (number.length >= 7 && !known.some((k) => samePhone(number, k))) {
        hits.push([span, says(phone)]);
      }
    }
  }
  if (email !== undefined) {
    const known = [...place.emails, ...network.shared_contacts.emails].map((e) => e.toLowerCase());
    for (const span of spans(EMAIL, text)) {
      if (!known.includes(text.slice(...span).toLowerCase())) hits.push([span, says(email)]);
    }
  }
  const each = (pattern: string, wrong: (group: string) => boolean, right: string) => {
    for (const m of text.matchAll(new RegExp(pattern, "giu"))) {
      if (wrong(m[1]!)) hits.push([[m.index, m.index + m[0].length], says(right)]);
    }
  };
  const [street, number] = splitStreet(place.street);
  if (number) {
    each(
      `(?<!${W})${phrase(street)}${S}+(\\d+${GAP}[a-z]?)(?!${W})`,
      (found) => found.replace(/[ \u00a0\u202f]/g, "").toLowerCase() !== number,
      place.street,
    );
  }
  if (place.city.trim() && POSTCODE.test(place.postcode)) {
    each(
      `(?<!${W})(\\d{4,5})${S}+${phrase(place.city)}(?!${W})`,
      (found) => found !== place.postcode,
      `${place.postcode} ${place.city}`,
    );
  }
  return hits;
}

function detailHits(details: string[], text: string, place: Location): Hit[] {
  const [street] = splitStreet(place.street);
  const numeric = !place.postcode || POSTCODE.test(place.postcode);
  const there: Record<string, boolean> = {
    // Without an entry in the record there is nothing to look for.
    legal_name: !place.legal_name || has(term(place.legal_name), text),
    street: !street || has(term(street), text),
    postcode: has(
      numeric ? new RegExp(`(?<!${W})\\d{4,5}(?!${W})`, "gu") : term(place.postcode),
      text,
    ),
    phone: has(PHONE, text),
    email: has(EMAIL, text),
  };
  const missing = details.filter((d) => !there[d]).map((d) => d.replace("_", " "));
  return missing.length ? [[[0, 0], `Missing: ${missing.join(", ")}.`]] : [];
}

export function matchItem(
  text: string,
  lang: Lang,
  on: string,
  channel: string,
  place: Location,
  network: Network,
): Finding[] {
  let findings = matchRules(text, brandFor(place, on, network), lang);
  const names = findings.filter((f) => f.rule_type === "naming");
  findings = findings.filter(
    (f) =>
      f.rule_type !== "naming" ||
      !names.some(
        (n) =>
          n !== f &&
          n.start <= f.start &&
          f.end <= n.end &&
          [...n.quote].length > [...f.quote].length,
      ),
  );
  findings = findings.filter(
    (f, i) =>
      !ONCE_PER_TEXT.has(f.rule_type) || !findings.slice(0, i).some((g) => g.rule_id === f.rule_id),
  );
  for (const rule of network.rules) {
    if (rule.channels && !rule.channels.includes(channel)) continue;
    let hits: Hit[] = [];
    if (rule.type === "offers") hits = offerHits(rule, text, lang, on, place, network);
    else if (rule.type === "contact") hits = contactHits(text, place, network);
    else if (rule.type === "required_details") hits = detailHits(rule.details, text, place);
    for (const [[start, end], message] of hits) {
      findings.push({
        rule_id: rule.id,
        rule_type: rule.type,
        severity: rule.severity,
        confidence: "exact",
        start,
        end,
        quote: text.slice(start, end),
        message,
        fix: null,
      });
    }
  }
  return findings.sort(
    (a, b) =>
      a.start - b.start ||
      a.end - b.end ||
      (a.rule_id < b.rule_id ? -1 : a.rule_id > b.rule_id ? 1 : 0),
  );
}

export const countWords = (text: string) => spans(WORDS, text).length;
