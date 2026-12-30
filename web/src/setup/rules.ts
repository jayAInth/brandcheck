/** Turns what somebody typed into a form into a rule, and back. */
import type { Lang, Network, NetworkRule, Rule, Severity } from "../engine/types";
import { rule as ruleSchema } from "./schema";
import { type AnyRule, type Kind, KINDS, type T } from "./words";
import { freeId, ruleIds } from "./work";

const OWN: Kind[] = ["contact", "location_name", "required_details", "offers"];
/** Rules of the network file: they need the list of locations or offers. */
export const isOwn = (r: AnyRule): r is NetworkRule => OWN.includes(r.type);

export const lines = (value: string) =>
  value
    .split("\n")
    .map((v) => v.trim())
    .filter(Boolean);
export const words = (value: string) => [
  ...new Set(
    value
      .split(/[\n,;]/)
      .map((v) => v.trim())
      .filter(Boolean),
  ),
];

/** "Gratis" and "gratis" are one word. Two entries would report each place twice. */
export const apart = <X extends { term?: unknown }>(terms: X[]): X[] => {
  const key = (x: X) => String(x.term).trim().toLowerCase();
  return terms.filter((x, i) => terms.findIndex((y) => key(y) === key(x)) === i);
};

/** Every field of every form, as typed. Only the ones of the chosen kind are used. */
export interface Draft {
  kind: Kind;
  id: string | null;
  severity: Severity;
  why: string;
  adjustable: boolean;
  langs: "both" | Lang;
  terms: { term: string; use: string }[];
  allow: string;
  names: string;
  when: string;
  notes: string;
  form: "du" | "Sie";
  maxWords: string;
  char: string;
  max: string;
  tone: string;
  breaks: string;
  fine: string;
  details: string[];
  channels: string[];
  priceWords: string;
  discountWords: string;
  /** Kept when a rule is edited, although the form does not show them. */
  why_de: string | null;
  approval: Rule["approval"];
}

const MILD: Kind[] = ["sentence_length", "character_limit", "judgement"];

export function newDraft(kind: Kind, t: T): Draft {
  return {
    kind,
    id: null,
    severity: MILD.includes(kind) ? "warning" : "error",
    why: t(...KINDS[kind].why),
    adjustable: false,
    langs: "both",
    terms: [{ term: "", use: "" }],
    allow: "",
    names: "",
    when: "",
    notes: "",
    form: "du",
    maxWords: "25",
    char: "!",
    max: "1",
    tone: "",
    breaks: "",
    fine: "",
    details: ["legal_name", "street", "postcode", "phone", "email"],
    channels: kind === "required_details" ? ["imprint"] : [],
    priceWords: "",
    discountWords: "Rabatt, Nachlass, günstiger, reduziert, discount, off",
    why_de: null,
    approval: null,
  };
}

export function draftOf(r: AnyRule, t: T): Draft {
  const base = { ...newDraft(r.type, t), id: r.id, severity: r.severity, why: r.why };
  const d: Draft = { ...base, why_de: r.why_de ?? null };
  if (isOwn(r)) {
    d.channels = r.channels ?? [];
    if (r.type === "required_details") d.details = r.details;
    if (r.type === "offers") {
      d.priceWords = r.price_words.join(", ");
      d.discountWords = r.discount_words.join(", ");
    }
    return d;
  }
  d.adjustable = r.adjustable;
  d.approval = r.approval;
  d.langs = r.lang.length === 2 ? "both" : r.lang[0]!;
  switch (r.type) {
    case "banned_terms":
      d.terms = r.terms.map((x) => ({ term: x.term, use: x.use ?? "" }));
      d.allow = r.allow_in.join("\n");
      break;
    case "naming":
      d.names = r.names.join("\n");
      break;
    case "required_text":
      d.when = r.when.join("\n");
      d.notes = r.any_of.join("\n");
      break;
    case "address":
      d.form = r.form;
      break;
    case "sentence_length":
      d.maxWords = String(r.max_words);
      break;
    case "character_limit":
      d.char = r.char;
      d.max = String(r.max);
      break;
    case "judgement":
      d.tone = r.rule;
      d.breaks = r.breaks.join("\n");
      d.fine = r.fine.join("\n");
  }
  return d;
}

export type FormErrors = Partial<Record<keyof Draft, string>>;
const whole = (v: string) => (/^\d{1,4}$/.test(v.trim()) ? Number(v) : NaN);

/** Which field of the form a problem in the rule belongs to. */
const FIELD: Record<string, keyof Draft> = {
  terms: "terms",
  allow_in: "allow",
  names: "names",
  when: "when",
  any_of: "notes",
  rule: "tone",
  breaks: "breaks",
  fine: "fine",
};

/** The rule a form describes, or what is still missing, by field. */
export function build(d: Draft, n: Network, t: T): { rule: AnyRule } | { errors: FormErrors } {
  const errors: FormErrors = {};
  const need = (field: keyof Draft, ok: boolean, en: string, de: string) => {
    if (!ok) errors[field] ??= t(en, de);
  };
  const used = ruleIds(n).filter((id) => id !== d.id);
  const id = (wanted: string) => d.id ?? freeId(wanted, used, "rule");
  const base = { severity: d.severity, why: d.why.trim(), why_de: d.why_de };
  need("why", !!base.why, "Say why, in one sentence.", "Nennen Sie den Grund in einem Satz.");

  const own = { ...base, channels: d.channels.length ? d.channels : null };
  const common = {
    ...base,
    lang: d.kind === "address" ? ["de"] : d.langs === "both" ? ["de", "en"] : [d.langs],
    adjustable: d.adjustable,
    approval: d.approval ?? null,
  };
  let out: unknown;
  switch (d.kind) {
    case "contact":
    case "location_name":
      out = { ...own, id: id(d.kind.replace("_", "-")), type: d.kind };
      break;
    case "required_details":
      need("details", d.details.length > 0, "Choose at least one.", "Wählen Sie mindestens eine.");
      out = { ...own, id: id("required-details"), type: d.kind, details: d.details };
      break;
    case "offers": {
      const amounts = { price_words: words(d.priceWords), discount_words: words(d.discountWords) };
      out = { ...own, id: id("offers"), type: d.kind, ...amounts };
      break;
    }
    case "banned_terms": {
      const terms = apart(
        d.terms
          .map((x) => ({ term: x.term.trim(), use: x.use.trim() || null }))
          .filter((x) => x.term),
      );
      need("terms", terms.length > 0, "Enter at least one word.", "Geben Sie ein Wort ein.");
      const name = `no-${terms[0]?.term ?? ""}`;
      out = { ...common, id: id(name), type: d.kind, terms, allow_in: lines(d.allow) };
      break;
    }
    case "naming": {
      const names = words(d.names);
      need("names", names.length > 0, "Enter at least one name.", "Geben Sie einen Namen ein.");
      out = { ...common, id: id(`name-${names[0] ?? ""}`), type: d.kind, names };
      break;
    }
    case "required_text": {
      const when = words(d.when);
      const notes = lines(d.notes);
      need(
        "when",
        when.length > 0,
        "Enter the word that needs the note.",
        "Geben Sie das Wort ein, zu dem der Hinweis gehört.",
      );
      need("notes", notes.length > 0, "Enter the note.", "Geben Sie den Hinweis ein.");
      out = { ...common, id: id(`note-${when[0] ?? ""}`), type: d.kind, when, any_of: notes };
      break;
    }
    case "address":
      out = { ...common, id: id(`say-${d.form}`), type: d.kind, form: d.form };
      break;
    case "sentence_length": {
      const max = whole(d.maxWords);
      need("maxWords", max >= 3, "Enter a number from 3.", "Geben Sie eine Zahl ab 3 ein.");
      out = { ...common, id: id("sentence-length"), type: d.kind, max_words: max };
      break;
    }
    case "character_limit": {
      const max = whole(d.max);
      need("max", max >= 0, "Enter a number from 0.", "Geben Sie eine Zahl ab 0 ein.");
      out = { ...common, id: id("exclamation-marks"), type: d.kind, char: d.char, max };
      break;
    }
    case "judgement": {
      const tone = d.tone.trim();
      need(
        "tone",
        tone.length >= 10,
        "Describe it in one full sentence.",
        "Beschreiben Sie es in einem ganzen Satz.",
      );
      need("tone", tone.length <= 500, "Use at most 500 characters.", "Höchstens 500 Zeichen.");
      const name = `tone-${tone.split(/\s+/).slice(0, 5).join(" ")}`;
      const examples = { breaks: lines(d.breaks), fine: lines(d.fine) };
      out = { ...common, id: id(name), type: d.kind, rule: tone, ...examples };
    }
  }
  if (Object.keys(errors).length) return { errors };
  if (OWN.includes(d.kind)) return { rule: out as NetworkRule };
  const checked = ruleSchema.safeParse(out);
  if (checked.success) return { rule: checked.data as Rule };
  const where = FIELD[String(checked.error.issues[0]?.path[0])] ?? "why";
  const message = t(
    "One entry cannot be used. It needs a letter or a digit, and at most 500 characters.",
    "Ein Eintrag geht so nicht. Er braucht einen Buchstaben oder eine Ziffer und höchstens 500 Zeichen.",
  );
  return { errors: { [where]: message } };
}

const withoutExceptions = (n: Network, id: string): Network => ({
  ...n,
  changes: n.changes
    .map((c) => ({ ...c, adjust: c.adjust.filter((a) => a.rule !== id) }))
    .filter((c) => c.adjust.length || c.add.length),
});

/** Adds the rule, or puts it in the place of the one with the same id. */
export function putRule(n: Network, r: AnyRule): Network {
  const put = <R extends { id: string }>(all: R[], one: R) =>
    all.some((x) => x.id === one.id) ? all.map((x) => (x.id === one.id ? one : x)) : [...all, one];
  if (isOwn(r)) return { ...n, rules: put(n.rules, r) };
  const next = { ...n, brand: { ...n.brand, rules: put(n.brand.rules, r) } };
  // An exception may only stay while the head office allows one.
  return r.adjustable ? next : withoutExceptions(next, r.id);
}

export function dropRule(n: Network, id: string): Network {
  const next = withoutExceptions(n, id);
  const offers = next.rules.some((r) => r.id === id && r.type === "offers");
  return {
    ...next,
    brand: { ...next.brand, rules: next.brand.rules.filter((r) => r.id !== id) },
    rules: next.rules.filter((r) => r.id !== id),
    offers: offers ? [] : next.offers,
  };
}

/** Rules most companies want, as a start. */
export function template(n: Network, t: T, lang: Lang): Network {
  const hype = {
    de: ["einzigartig*", "revolutionär*", "weltbest*", "garantiert", "nur heute"],
    en: ["unique", "revolutionary", "world-class", "guaranteed", "today only"],
  }[lang];
  const drafts: Draft[] = [
    {
      ...newDraft("banned_terms", t),
      severity: "warning",
      terms: hype.map((term) => ({ term, use: "" })),
      why: t("Big words make people doubtful.", "Große Worte machen Leser misstrauisch."),
    },
    { ...newDraft("sentence_length", t), adjustable: true },
    { ...newDraft("character_limit", t), adjustable: true },
    { ...newDraft("contact", t) },
    {
      ...newDraft("judgement", t),
      tone: t(
        "Do not put readers under pressure, for example with fear or a false last chance.",
        "Setzen Sie Leser nicht unter Druck, zum Beispiel mit Angst oder einer falschen letzten Chance.",
      ),
      why: t("People who feel pushed do not come back.", "Wer sich gedrängt fühlt, geht."),
    },
  ];
  return drafts.reduce((all, d) => {
    const made = build(d, all, t);
    return "rule" in made ? putRule(all, made.rule) : all;
  }, n);
}

// --- Offers ---------------------------------------------------------------------------------

export interface OfferDraft {
  id: string | null;
  name: string;
  terms: string;
  prices: string;
  discounts: string;
  from: string;
  to: string;
  locations: string[];
}

/** "89", "89,90", "1.299,00 €" -> a number with at most two decimals. */
export function amount(value: string): number | null {
  const bare = value.trim().replace(/\s*(€|EUR|%)$/i, "");
  const m = /^(\d{1,3}(?:[.,\s]?\d{3})*|\d+)(?:[.,](\d{1,2}))?$/.exec(bare);
  if (!m) return null;
  const whole = Number(m[1]!.replace(/\D/g, ""));
  const n = (whole * 100 + Number((m[2] ?? "0").padEnd(2, "0"))) / 100;
  return n > 0 && n < 1e7 ? n : null;
}
/** "89,90; 49" are two prices. A comma between digits belongs to the number. */
const amounts = (value: string) =>
  value
    .split(/;|\n|,\s+/)
    .map((v) => v.trim())
    .filter(Boolean)
    .map(amount);

export function putOffer(n: Network, o: OfferDraft, t: T) {
  const errors: Partial<Record<keyof OfferDraft, string>> = {};
  const name = o.name.trim();
  if (!/[\p{L}\p{N}]/u.test(name)) errors.name = t("Enter a name.", "Geben Sie einen Namen ein.");
  const prices = amounts(o.prices);
  const discounts = amounts(o.discounts);
  const wrong = t("Write numbers such as 89 or 89,90.", "Schreiben Sie Zahlen wie 89 oder 89,90.");
  if (prices.includes(null)) errors.prices = wrong;
  if (discounts.includes(null)) errors.discounts = wrong;
  if (!o.from) errors.from = t("Enter the first day.", "Geben Sie den ersten Tag ein.");
  if (o.from && o.to && o.to < o.from) {
    errors.to = t("This is before the first day.", "Das liegt vor dem ersten Tag.");
  }
  if (Object.keys(errors).length) return { errors };
  const old = n.offers.find((x) => x.id === o.id);
  const id =
    o.id ??
    freeId(
      name,
      n.offers.map((x) => x.id),
      "offer",
    );
  const regions = old?.only_for?.regions ?? [];
  const made = {
    id,
    name,
    terms: words(o.terms).length ? words(o.terms) : [name],
    prices: prices as number[],
    discounts: discounts as number[],
    valid_from: o.from,
    valid_to: o.to || null,
    only_for: o.locations.length || regions.length ? { regions, locations: o.locations } : null,
  };
  const offers = old ? n.offers.map((x) => (x.id === id ? made : x)) : [...n.offers, made];
  return { network: { ...n, offers } };
}
