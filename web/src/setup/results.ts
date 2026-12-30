/** What the pages show: findings, views of locations, and which texts still need a tone check. */
import { matchItem } from "../engine/franchise";
import { brandFor } from "../engine/local";
import { active } from "../engine/matcher";
import {
  type Case,
  type Checked,
  checkPeriod,
  type LocationView,
  type Period,
  type Round,
  viewLocation,
} from "../engine/network";
import { applyEdit } from "../engine/offsets";
import type { Finding, Item, JudgementRule, Lang, Location, Network } from "../engine/types";
import type { ToneFinding, Work } from "./work";

// --- Tone -----------------------------------------------------------------------------------

export const MAX_BATCH_TEXTS = 8;
export const MAX_BATCH_CHARS = 12_000;
export const MAX_TONE_RULES = 20;

export const toneRulesOf = (rules: Network["brand"]["rules"], lang: Lang) =>
  rules.filter(
    (r): r is JudgementRule => r.type === "judgement" && active(r) && r.lang.includes(lang),
  );

/** Changes when the meaning of a tone rule changes. Then a text has to be read again. */
export const signature = (rules: JudgementRule[]) =>
  JSON.stringify(rules.map((r) => [r.id, r.rule, r.breaks, r.fine]));

/** The imprint is a list of facts. It has no tone. */
const hasTone = (t: Item) => t.channel !== "imprint";

export interface Batch {
  lang: Lang;
  rules: JudgementRule[];
  key: string;
  texts: Item[];
}

export interface TonePlan {
  read: number;
  /** Texts that could be read, in requests of a few texts. */
  batches: Batch[];
  waiting: number;
  tooLong: number;
}

function toneFor(n: Network) {
  const known = new Map<string, { rules: JudgementRule[]; key: string }>();
  const places = new Map(n.locations.map((p) => [p.id, p]));
  return (t: Item) => {
    const id = `${t.location}|${t.lang}|${n.changes.length ? t.date : ""}`;
    let entry = known.get(id);
    if (!entry) {
      const rules = toneRulesOf(brandFor(places.get(t.location)!, t.date, n).rules, t.lang);
      known.set(id, (entry = { rules, key: signature(rules) }));
    }
    return entry;
  };
}

export function planTone(w: Work, texts: Item[]): TonePlan {
  const rulesFor = toneFor(w.network);
  const plan: TonePlan = { read: 0, batches: [], waiting: 0, tooLong: 0 };
  const open = new Map<string, Batch>();
  for (const t of texts) {
    const { rules, key } = rulesFor(t);
    if (!rules.length || !hasTone(t)) continue;
    if (w.tone[t.id]?.rules === key) {
      plan.read++;
      continue;
    }
    if (t.text.length > MAX_BATCH_CHARS) {
      plan.tooLong++;
      continue;
    }
    plan.waiting++;
    const group = `${t.lang}${key}`;
    let batch = open.get(group);
    const size = batch?.texts.reduce((n, x) => n + x.text.length, 0) ?? 0;
    if (!batch || batch.texts.length >= MAX_BATCH_TEXTS || size + t.text.length > MAX_BATCH_CHARS) {
      batch = { lang: t.lang, rules, key, texts: [] };
      open.set(group, batch);
      plan.batches.push(batch);
    }
    batch.texts.push(t);
  }
  return plan;
}

// --- Findings -------------------------------------------------------------------------------

export type Shown = Finding & { rewrite?: string | null };

/** Without the rules nothing was checked, and the pages say so. */
export const ruleCount = (n: Network) => n.brand.rules.filter(active).length + n.rules.length;
export const draftRules = (n: Network) => n.brand.rules.filter((r) => !active(r));

/** A new wording is only shown if it breaks no rule that code can check. */
export function safeRewrite(
  text: string,
  f: Shown,
  check: (text: string) => Finding[],
): string | null {
  if (!f.rewrite) return null;
  const edited = applyEdit(text, { start: f.start, end: f.end, replacement: f.rewrite });
  return check(edited).length > check(text).length ? null : f.rewrite;
}

export const byPlace = (a: Finding, b: Finding) => a.start - b.start || a.end - b.end;

export function checkText(
  text: string,
  lang: Lang,
  on: string,
  channel: string,
  place: Location,
  n: Network,
): Finding[] {
  return matchItem(text, lang, on, channel, place, n);
}

/** The text with every ready-made fix. Fixes that touch each other are left for a person. */
export function repaired(text: string, findings: Shown[]): { text: string; fixes: number } {
  const edits = findings
    .flatMap(
      (f) => f.fix ?? (f.rewrite ? [{ start: f.start, end: f.end, replacement: f.rewrite }] : []),
    )
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const apart: typeof edits = [];
  for (const e of edits) if (!apart.length || apart.at(-1)!.end <= e.start) apart.push(e);
  return { text: apart.reduceRight(applyEdit, text), fixes: apart.length };
}

// --- Locations ------------------------------------------------------------------------------

export const monthsOf = (texts: Item[]) =>
  [...new Set(texts.map((t) => t.date.slice(0, 7)))].sort().reverse();

export function findAll(w: Work): Checked {
  const rulesFor = toneFor(w.network);
  const modelFindings = w.texts.flatMap((t) => {
    const read = w.tone[t.id];
    if (!read || read.rules !== rulesFor(t).key) return [];
    return read.findings.map((f): ToneFinding & { item: string } => ({ ...f, item: t.id }));
  });
  return checkPeriod(period(w.texts, modelFindings), w.network.locations, w.network);
}

function period(items: Item[], modelFindings: Period["modelFindings"] = []): Period {
  const days = items.map((i) => i.date).sort();
  return { from: days[0] ?? "", to: days.at(-1) ?? "", items, modelFindings };
}

export interface Overview {
  period: Period;
  earlier: string | null;
  views: LocationView[];
}

/** `month` is "" for all texts. With a month, the one before it is the comparison. */
export function overviewOf(w: Work, found: Checked, month: string, today: string): Overview {
  const round = (m: string): Round => {
    const items = m ? w.texts.filter((t) => t.date.startsWith(m)) : w.texts;
    return { period: period(items), checked: found };
  };
  const now = round(month);
  const earlier = month ? (monthsOf(w.texts).find((m) => m < month) ?? null) : null;
  const before = earlier ? round(earlier) : null;
  const { network: n } = w;
  const views = n.locations.map((p) =>
    viewLocation(p, now, before, w.decisions, today, n, n.settings.status),
  );
  return { period: now.period, earlier, views };
}

export type Group = "fix" | "look" | "clear" | "little" | "nothing";
export const GROUPS: Group[] = ["fix", "look", "clear", "little", "nothing"];

export const isOpen = (c: Case) => ["open", "accepted"].includes(c.status.state);

/** Groups, not ranks: inside a group the order is alphabetical. */
export function groupOf(v: LocationView): Group {
  const open = v.cases.filter(isOpen);
  if (open.some((c) => c.severity === "error" && !c.status.needsConfirmation)) return "fix";
  if (open.length) return "look";
  if (v.status === "nothing_checked") return "nothing";
  return v.status === "not_enough_data" ? "little" : "clear";
}
