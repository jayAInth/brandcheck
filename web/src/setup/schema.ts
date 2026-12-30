/**
 * The set-up file. It has the same fields as network.yml with the brand inside, so the command
 * line reads it as it is. fixtures/setups.json keeps both checks together.
 */
import { z } from "zod";
import { applySettings, loosened } from "../engine/local";
import { DETAILS, type Item, type Network } from "../engine/types";

const lang = z.enum(["de", "en"]);
const severity = z.enum(["error", "warning", "info"]);
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = z.string().min(1);
const list = <T extends z.ZodType>(of: T) => z.array(of).max(5_000).default([]);
const day = z.iso.date();
const nullable = <T extends z.ZodType>(of: T) => of.nullable().default(null);

/** Words end up in a pattern. They are escaped there, and their length is limited here. */
export const phrase = z
  .string()
  .min(1)
  .max(500)
  .refine((v) => v.replaceAll("*", "").trim() !== "", "needs a character besides * and spaces");
export const properName = z
  .string()
  .min(1)
  .max(200)
  .refine((v) => /[\p{L}\p{N}]/u.test(v), "needs at least one letter or digit");

const common = {
  id: slug,
  severity: severity.default("warning"),
  lang: z.array(lang).min(1).default(["de", "en"]),
  why: text,
  why_de: nullable(text),
  adjustable: z.boolean().default(false),
  approval: nullable(
    z.strictObject({
      status: z.enum(["draft", "approved"]),
      by: nullable(z.string()),
      on: nullable(day),
      source_quote: nullable(z.string()),
    }),
  ),
};

export const rule = z.discriminatedUnion("type", [
  z.strictObject({
    ...common,
    type: z.literal("banned_terms"),
    terms: z.array(z.strictObject({ term: phrase, use: nullable(z.string()) })).min(1),
    allow_in: list(phrase),
  }),
  z.strictObject({
    ...common,
    type: z.literal("required_text"),
    when: z.array(phrase).min(1),
    any_of: z.array(phrase).min(1),
  }),
  z.strictObject({ ...common, type: z.literal("naming"), names: z.array(properName).min(1) }),
  z.strictObject({
    ...common,
    type: z.literal("sentence_length"),
    max_words: z.number().int().positive(),
  }),
  z.strictObject({
    ...common,
    type: z.literal("address"),
    form: z.enum(["du", "Sie"]),
    lang: z.array(lang).default(["de"]),
  }),
  z.strictObject({
    ...common,
    type: z.literal("character_limit"),
    char: z.string().refine((c) => [...c].length === 1, "has to be one character"),
    max: z.number().int().min(0),
  }),
  z.strictObject({
    ...common,
    type: z.literal("judgement"),
    rule: text,
    breaks: list(text),
    fine: list(text),
  }),
]);

const brand = z.strictObject({
  schema_version: z.literal(1),
  id: slug,
  name: text,
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  about: z.string().default(""),
  protected_names: list(text),
  rules: list(rule),
});

const location = z.strictObject({
  id: slug,
  name: properName,
  region: slug.default("all"),
  lang: lang.default("de"),
  channels: list(slug),
  legal_name: z.string().default(""),
  street: z.string().default(""),
  postcode: z.string().default(""),
  city: z.string().default(""),
  phones: list(text),
  emails: list(text),
  former_names: list(phrase),
  pages: list(z.strictObject({ url: text, channel: slug })),
});

const price = z
  .number()
  .positive()
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "has at most two decimals");

const offer = z
  .strictObject({
    id: slug,
    name: text,
    terms: z.array(phrase).min(1),
    prices: list(price),
    discounts: list(price),
    valid_from: day,
    valid_to: nullable(day),
    only_for: nullable(z.strictObject({ regions: list(slug), locations: list(slug) })),
  })
  .refine((o) => !o.valid_to || o.valid_to >= o.valid_from, "ends before it starts");

const own = {
  id: slug,
  severity: severity.default("error"),
  why: text,
  why_de: nullable(text),
  channels: nullable(z.array(slug)),
};
const networkRule = z.discriminatedUnion("type", [
  z.strictObject({
    ...own,
    type: z.literal("offers"),
    price_words: list(phrase),
    discount_words: list(phrase),
  }),
  z.strictObject({ ...own, type: z.literal("contact") }),
  z.strictObject({ ...own, type: z.literal("location_name") }),
  z.strictObject({
    ...own,
    type: z.literal("required_details"),
    details: z.array(z.enum(DETAILS)).min(1),
  }),
]);

const change = z.strictObject({
  for: z
    .strictObject({ region: nullable(slug), location: nullable(slug) })
    .refine((t) => (t.region === null) !== (t.location === null), "names a region or a location"),
  add: list(rule),
  adjust: list(
    z.strictObject({
      rule: slug,
      set: z.strictObject({
        max_words: nullable(z.number().int()),
        max: nullable(z.number().int()),
        any_of: nullable(z.array(phrase)),
        allow_in: nullable(z.array(phrase)),
        severity: nullable(severity),
        off: z.boolean().default(false),
      }),
      reason: text,
      approved_by: text,
      until: nullable(day),
    }),
  ),
});

const days = z.number().int().min(1);
const shape = z.strictObject({
  schema_version: z.literal(1),
  id: slug,
  name: text,
  brand,
  settings: z
    .strictObject({
      answer_within_days: z
        .strictObject({
          error: days.default(14),
          warning: days.default(30),
          info: days.default(60),
        })
        .prefault({}),
      status: z
        .strictObject({
          min_items: z.number().int().min(1).default(5),
          min_words: z.number().int().min(0).default(60),
          frequent_above: z.number().gt(0).lt(1).default(0.2),
        })
        .prefault({}),
    })
    .prefault({}),
  channels: z.array(slug).min(1),
  shared_contacts: z.strictObject({ phones: list(text), emails: list(text) }).prefault({}),
  rules: list(networkRule),
  offers: list(offer),
  changes: list(change),
  // The browser may keep a set-up that has no locations yet. The command line needs one.
  locations: list(location),
});

/** What a schema cannot say: names that belong together, and who may loosen which rule. */
export function inconsistencies(n: Network): string[] {
  const errors: string[] = [];
  const twice = (what: string, ids: string[]) => {
    for (const id of new Set(ids)) {
      if (ids.indexOf(id) !== ids.lastIndexOf(id)) errors.push(`${what} ${id} is used twice`);
    }
  };
  const office = [...n.brand.rules, ...n.rules].map((r) => r.id);
  const ids = n.locations.map((p) => p.id);
  const regions = n.locations.map((p) => p.region);
  twice("rule", office);
  twice("location", ids);
  twice(
    "offer",
    n.offers.map((o) => o.id),
  );
  const channel = (who: string, used: string[]) => {
    for (const c of used) if (!n.channels.includes(c)) errors.push(`${who}: unknown channel ${c}`);
  };
  for (const p of n.locations) {
    channel(`location ${p.id}`, [...p.channels, ...p.pages.map((x) => x.channel)]);
  }
  for (const r of n.rules) channel(`rule ${r.id}`, r.channels ?? []);
  for (const o of n.offers) {
    const scope = [
      ...(o.only_for?.regions.filter((r) => !regions.includes(r)) ?? []),
      ...(o.only_for?.locations.filter((l) => !ids.includes(l)) ?? []),
    ];
    for (const x of scope) errors.push(`offer ${o.id}: unknown region or location ${x}`);
  }
  for (const c of n.changes) {
    const target = c.for.region ? `region ${c.for.region}` : `location ${c.for.location}`;
    const covered = c.for.region ? regions.includes(c.for.region) : ids.includes(c.for.location!);
    if (!covered) errors.push(`changes: unknown ${target}`);
    for (const r of c.add) {
      if (office.includes(r.id)) errors.push(`${target}: rule ${r.id} belongs to the head office`);
    }
    for (const a of c.adjust) {
      const old = n.brand.rules.find((r) => r.id === a.rule);
      if (!old) {
        errors.push(`${target}: the brand has no rule ${a.rule}`);
        continue;
      }
      try {
        const next = applySettings(old, a.set);
        if (next && !rule.safeParse(next).success) throw new Error(`rule ${a.rule}: wrong value`);
        const ways = loosened(old, next);
        if (ways.length && !old.adjustable) {
          errors.push(`${target} loosens ${old.id} (${ways.join(", ")}), but it is not adjustable`);
        }
      } catch (e) {
        errors.push(`${target}: ${(e as Error).message}`);
      }
    }
  }
  for (const p of n.locations) {
    const mine = n.changes.filter((c) =>
      c.for.region ? c.for.region === p.region : c.for.location === p.id,
    );
    twice(
      `location ${p.id}: added rule`,
      mine.flatMap((c) => c.add.map((r) => r.id)),
    );
    twice(
      `location ${p.id}: change of rule`,
      mine.flatMap((c) => c.adjust.map((a) => a.rule)),
    );
  }
  return errors;
}

export const network = shape.superRefine((n, ctx) => {
  for (const message of inconsistencies(n as Network)) ctx.addIssue({ code: "custom", message });
});

export const item = z.object({
  id: text,
  location: slug,
  channel: slug,
  date: day,
  url: z.string().default(""),
  lang,
  text: text.max(20_000),
  added: day,
}) satisfies z.ZodType<Item>;

/** "brand.rules.0.terms: needs ..." for a person who edits the file by hand. */
export function problems(error: z.ZodError): string[] {
  return error.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ` : "") + i.message);
}
