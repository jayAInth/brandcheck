/** Turns rows of a spreadsheet into locations and texts. */
import { toDay } from "../engine/csv";
import type { Location } from "../engine/types";
import { MAX_TEXT, type NewLocation, type NewText, sameName, slug } from "./work";
import type { T } from "./words";

/** Which column of the table holds a field. -1 means none. */
export type Match<F extends string> = Record<F, number>;

export const LOCATION_FIELDS = {
  name: ["location", "name", "standort", "filiale", "store", "shop", "branch", "betrieb"],
  street: ["street", "address", "straße", "strasse", "adresse", "anschrift"],
  postcode: ["postcode", "zip", "plz", "postleitzahl", "postal code"],
  city: ["city", "town", "stadt", "ort"],
  phone: ["phone", "telephone", "tel", "telefon", "telefonnummer"],
  email: ["email", "e-mail", "mail"],
  legal_name: ["legal_name", "legal name", "company", "firma", "firmenname", "gmbh"],
  lang: ["lang", "language", "sprache"],
} as const;
export const TEXT_FIELDS = {
  text: ["text", "content", "post", "caption", "message", "inhalt", "beitrag", "nachricht"],
  location: LOCATION_FIELDS.name,
  date: ["date", "published", "datum", "veröffentlicht", "created", "day"],
  channel: ["channel", "kanal", "platform", "plattform", "source", "quelle", "medium"],
  url: ["url", "link", "permalink"],
} as const;

/** Compares headings with the usual names. An exact name wins over one that only contains it. */
export function guess<F extends string>(
  header: string[],
  fields: Record<F, readonly string[]>,
): Match<F> {
  const names = header.map((h) => h.normalize("NFC").trim().toLowerCase());
  const taken = new Set<number>();
  const found = {} as Match<F>;
  const keys = Object.keys(fields) as F[];
  for (const k of keys) found[k] = -1;
  for (const test of [
    (h: string, w: string) => h === w,
    (h: string, w: string) => h.split(/[^\p{L}]+/u).includes(w),
  ]) {
    for (const k of keys) {
      if (found[k] >= 0) continue;
      const at = names.findIndex((h, i) => !taken.has(i) && fields[k].some((w) => test(h, w)));
      if (at >= 0) {
        found[k] = at;
        taken.add(at);
      }
    }
  }
  return found;
}

/** Without a known heading, the first row is probably data. */
export const hasHeader = <F extends string>(m: Match<F>) =>
  (Object.values(m) as number[]).some((i) => i >= 0);

export interface RowProblem {
  row: number;
  problem: string;
}

const pick = (row: string[], at: number) => (at < 0 ? "" : (row[at] ?? "").trim());

export function readLocations(
  rows: string[][],
  m: Match<keyof typeof LOCATION_FIELDS>,
  first: number,
  t: T,
): { locations: NewLocation[]; problems: RowProblem[] } {
  const locations: NewLocation[] = [];
  const problems: RowProblem[] = [];
  rows.forEach((r, i) => {
    const name = pick(r, m.name).slice(0, 200);
    if (!/[\p{L}\p{N}]/u.test(name)) {
      problems.push({ row: i + first, problem: t("no name", "kein Name") });
      return;
    }
    const lang = pick(r, m.lang).toLowerCase().slice(0, 2);
    const some = (v: string) => (v ? [v] : []);
    locations.push({
      name,
      street: pick(r, m.street),
      postcode: pick(r, m.postcode),
      city: pick(r, m.city),
      phones: some(pick(r, m.phone)),
      emails: some(pick(r, m.email)),
      legal_name: pick(r, m.legal_name),
      ...((lang === "de" || lang === "en") && { lang }),
    });
  });
  return { locations, problems };
}

const CHANNEL: [RegExp, string][] = [
  [/instagram|facebook|linkedin|tiktok|social|twitter|^x$/, "social"],
  [/web|site|blog/, "website"],
  [/newsletter|mail/, "newsletter"],
  [/imprint|impressum/, "imprint"],
  [/offer|angebot|anzeige|^ad$|^ads$/, "offer"],
];
export const channelOf = (value: string) =>
  CHANNEL.find(([p]) => p.test(value.toLowerCase()))?.[1] ?? (slug(value) || "other");

export interface TextRows {
  texts: (Omit<NewText, "location"> & { location: string })[];
  problems: RowProblem[];
  /** Names in the table that are not in the list of locations. */
  unknown: string[];
}

/** `everywhere` is the location for all rows if the table has no such column. */
export function readTexts(
  rows: string[][],
  m: Match<keyof typeof TEXT_FIELDS>,
  first: number,
  places: Location[],
  defaults: { location: string; date: string; channel: string },
  t: T,
): TextRows {
  const texts: TextRows["texts"] = [];
  const problems: RowProblem[] = [];
  const unknown = new Set<string>();
  rows.forEach((r, i) => {
    const refuse = (problem: string) => problems.push({ row: i + first, problem });
    const text = pick(r, m.text);
    if (!text) return refuse(t("no text", "kein Text"));
    if (text.length > MAX_TEXT) {
      return refuse(t(`longer than ${MAX_TEXT} characters`, `länger als ${MAX_TEXT} Zeichen`));
    }
    const given = pick(r, m.date);
    const date = given ? toDay(given) : defaults.date;
    if (!date) return refuse(t(`not a date: ${given}`, `kein Datum: ${given}`));
    const name = m.location < 0 ? defaults.location : pick(r, m.location).slice(0, 200);
    if (!/[\p{L}\p{N}]/u.test(name)) return refuse(t("no location", "kein Standort"));
    const place = places.find((p) => sameName(p, name));
    if (!place) unknown.add(name);
    const channel = pick(r, m.channel);
    texts.push({
      location: place?.id ?? name,
      date,
      text,
      channel: channel ? channelOf(channel) : defaults.channel,
      url: pick(r, m.url),
    });
  });
  return { texts, problems, unknown: [...unknown] };
}
