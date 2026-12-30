/** Everything a visitor has set up, and the changes the pages make to it. No React in here. */
import { z } from "zod";
import { detectLanguage } from "../engine/matcher";
import type { CaseEvent } from "../engine/network";
import type { Finding, Item, Lang, Location, Network, Rule } from "../engine/types";
import { item, network as networkSchema, problems } from "./schema";

/** One text that the AI service has read for tone. */
export interface ToneRead {
  on: string;
  /** Which tone rules it was read with. If they change, the text has to be read again. */
  rules: string;
  findings: ToneFinding[];
}
export type ToneFinding = Finding & { rewrite?: string | null };

export interface Work {
  network: Network;
  texts: Item[];
  decisions: Record<string, CaseEvent[]>;
  tone: Record<string, ToneRead>;
}

export const CHANNELS = ["website", "social", "offer", "newsletter", "imprint", "other"];
export const MAX_TEXTS = 5_000;
export const MAX_TEXT = 20_000;
export const MAX_FILE = 20_000_000;

export function emptyWork(): Work {
  return {
    network: {
      schema_version: 1,
      id: "my-company",
      name: "My company",
      brand: {
        schema_version: 1,
        id: "my-company",
        name: "My company",
        version: "1.0.0",
        about: "",
        protected_names: [],
        rules: [],
      },
      settings: {
        answer_within_days: { error: 14, warning: 30, info: 60 },
        status: { min_items: 5, min_words: 60, frequent_above: 0.2 },
      },
      channels: CHANNELS,
      shared_contacts: { phones: [], emails: [] },
      rules: [],
      offers: [],
      changes: [],
      locations: [],
    },
    texts: [],
    decisions: {},
    tone: {},
  };
}

const SPECIAL: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss" };

/** "Café Köln-Süd" -> "cafe-koeln-sued" */
export function slug(value: string): string {
  const plain = value
    .normalize("NFC")
    .toLowerCase()
    .replace(/[äöüß]/g, (c) => SPECIAL[c]!)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return plain
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60)
    .replace(/-$/, "");
}

export function freeId(wanted: string, used: Iterable<string>, fallback = "item"): string {
  const taken = new Set(used);
  const base = slug(wanted) || fallback;
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}-${n}`;
    if (!taken.has(id)) return id;
  }
}

export const ruleIds = (n: Network) => [...n.brand.rules, ...n.rules].map((r) => r.id);

export function rename(w: Work, name: string): Work {
  const id = slug(name) || "my-company";
  const { network: n } = w;
  return { ...w, network: { ...n, id, name, brand: { ...n.brand, id, name } } };
}

export const setNetwork = (w: Work, change: Partial<Network>): Work => ({
  ...w,
  network: { ...w.network, ...change },
});

export const setRules = (w: Work, rules: Rule[]): Work =>
  setNetwork(w, { brand: { ...w.network.brand, rules } });

export function blankLocation(id: string, name: string, lang: Lang): Location {
  return {
    id,
    name,
    region: "all",
    lang,
    channels: [],
    legal_name: "",
    street: "",
    postcode: "",
    city: "",
    phones: [],
    emails: [],
    former_names: [],
    pages: [],
  };
}

export type NewLocation = Partial<Omit<Location, "id">> & { name: string };

const fold = (s: string) => s.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
export const sameName = (p: Location, name: string) =>
  fold(p.name) === fold(name) || p.id === name.trim();

/** Adds locations. One that is there already gets the new details, but loses none. */
export function addLocations(w: Work, rows: NewLocation[], lang: Lang): Work {
  const locations = [...w.network.locations];
  for (const { name, ...details } of rows) {
    const given = Object.fromEntries(
      Object.entries(details).filter(([, v]) => (Array.isArray(v) ? v.length : v)),
    );
    const at = locations.findIndex((p) => sameName(p, name));
    if (at >= 0) locations[at] = { ...locations[at]!, ...given };
    else {
      const used = locations.map((p) => p.id);
      locations.push({ ...blankLocation(freeId(name, used, "location"), name, lang), ...given });
    }
  }
  return setNetwork(w, { locations });
}

export function dropTexts(w: Work, gone: (t: Item) => boolean): Work {
  const texts = w.texts.filter((t) => !gone(t));
  const left = new Set(texts.map((t) => t.id));
  return {
    ...w,
    texts,
    decisions: Object.fromEntries(
      Object.entries(w.decisions).filter(([key]) => left.has(key.split("|", 1)[0]!)),
    ),
    tone: Object.fromEntries(Object.entries(w.tone).filter(([id]) => left.has(id))),
  };
}

export function removeLocation(w: Work, id: string): Work {
  const { network: n } = w;
  const next = setNetwork(w, {
    locations: n.locations.filter((p) => p.id !== id),
    changes: n.changes.filter((c) => c.for.location !== id),
    offers: n.offers.map((o) => {
      if (!o.only_for) return o;
      // An offer that was only for this location must not become one for everybody.
      const locations = o.only_for.locations.filter((x) => x !== id);
      return { ...o, only_for: { ...o.only_for, locations } };
    }),
  });
  return dropTexts(next, (t) => t.location === id);
}

export type NewText = {
  location: string;
  channel: string;
  date: string;
  text: string;
  url?: string;
  lang?: Lang;
};

/** A location is written to in the language of most of its texts. */
function languageOf(p: Location, texts: Item[]): Lang {
  const mine = texts.filter((t) => t.location === p.id);
  const german = mine.filter((t) => t.lang === "de").length;
  if (!mine.length || german * 2 === mine.length) return p.lang;
  return german * 2 > mine.length ? "de" : "en";
}

/** Skips a text that is there already: same location, day and words. */
export function addTexts(w: Work, rows: NewText[], today: string): { work: Work; same: number } {
  const key = (t: { location: string; date: string; text: string }) =>
    `${t.location}|${t.date}|${t.text}`;
  const seen = new Set(w.texts.map(key));
  let next = w.texts.reduce((n, t) => Math.max(n, Number(/^t(\d+)$/.exec(t.id)?.[1] ?? 0)), 0);
  const texts = [...w.texts];
  let same = 0;
  for (const r of rows) {
    if (seen.has(key(r))) {
      same++;
      continue;
    }
    seen.add(key(r));
    texts.push({
      id: `t${++next}`,
      location: r.location,
      channel: r.channel,
      date: r.date,
      url: r.url ?? "",
      lang: r.lang ?? detectLanguage(r.text),
      text: r.text,
      added: today,
    });
  }
  const channels = [...new Set([...w.network.channels, ...texts.map((t) => t.channel)])];
  const locations = w.network.locations.map((p) => ({ ...p, lang: languageOf(p, texts) }));
  return { work: { ...setNetwork(w, { channels, locations }), texts }, same };
}

// --- One file with everything --------------------------------------------------------------

const ACTIONS = [
  "found",
  "confirm",
  "accept",
  "dispute",
  "fix",
  "waive",
  "withdraw",
  "reopen",
] as const;
const events = z.array(
  z.object({
    on: z.iso.date(),
    action: z.enum(ACTIONS),
    by: z.string(),
    reason: z.string().optional(),
    until: z.string().optional(),
  }),
);
const finding = z.object({
  rule_id: z.string(),
  rule_type: z.literal("judgement"),
  severity: z.enum(["error", "warning", "info"]),
  confidence: z.enum(["high", "medium", "low"]),
  start: z.number().int().min(0),
  end: z.number().int().min(1),
  quote: z.string().min(1),
  message: z.string(),
  fix: z.null(),
  rewrite: z.string().nullish(),
});
const tone = z.record(
  z.string(),
  z.object({ on: z.string(), rules: z.string(), findings: z.array(finding) }),
);

/** The command line reads this file as it is. It ignores the decisions. */
export const exportWork = (w: Work): string =>
  JSON.stringify({ ...w.network, texts: w.texts, decisions: w.decisions, tone: w.tone }, null, 1) +
  "\n";

export class ImportProblem extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join("\n"));
  }
}

/** Reads a set-up file, or a brand file of the command line, which only has rules. */
export async function importWork(raw: string): Promise<Work> {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    const { parse } = await import("yaml");
    try {
      data = parse(raw, { schema: "core" });
    } catch {
      throw new ImportProblem(["This is not a set-up file. It is neither JSON nor YAML."]);
    }
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new ImportProblem(["This is not a set-up file."]);
  }
  const { texts = [], decisions = {}, tone: read = {}, ...rest } = data as Record<string, unknown>;
  if (typeof rest.brand === "string") {
    throw new ImportProblem([
      `This file points to another file with the rules (${rest.brand}). Open that one.`,
    ]);
  }
  const body =
    "brand" in rest ? rest : { ...emptyWork().network, id: rest.id, name: rest.name, brand: rest };
  const n = networkSchema.safeParse(body);
  const t = z.array(item).max(MAX_TEXTS).safeParse(texts);
  const e = z.record(z.string(), events).safeParse(decisions);
  const a = tone.safeParse(read);
  if (!n.success || !t.success || !e.success || !a.success) {
    throw new ImportProblem([
      ...(n.error ? problems(n.error) : []),
      ...(t.error ? problems(t.error).map((p) => `texts.${p}`) : []),
      ...(e.error ? problems(e.error).map((p) => `decisions.${p}`) : []),
      ...(a.error ? problems(a.error).map((p) => `tone.${p}`) : []),
    ]);
  }
  const places = new Set(n.data.locations.map((p) => p.id));
  const lost = t.data.find((x) => !places.has(x.location));
  if (lost) throw new ImportProblem([`texts: unknown location ${lost.location}`]);
  const byId = new Map(t.data.map((x) => [x.id, x.text]));
  if (byId.size < t.data.length) throw new ImportProblem(["texts: an id is used twice"]);
  return {
    network: n.data as Network,
    texts: t.data,
    decisions: e.data,
    tone: Object.fromEntries(
      Object.entries(a.data).flatMap(([id, r]) => {
        const text = byId.get(id);
        if (text === undefined) return [];
        // A quote that is not at its place in the text is not evidence.
        const findings = r.findings.filter((f) => text.slice(f.start, f.end) === f.quote);
        return [[id, { ...r, findings }]];
      }),
    ),
  };
}
