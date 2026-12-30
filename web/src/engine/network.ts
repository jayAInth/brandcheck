/** Runs, decisions and numbers of a network. Same logic as network_run.py and cases.py. */
import { countWords, matchItem } from "./franchise";
import type { Brand, DeterministicRule, Finding, JudgementRule, Lang, Severity } from "./types";

export interface Location {
  id: string;
  name: string;
  region: string;
  lang: Lang;
  channels: string[];
  legal_name: string;
  street: string;
  postcode: string;
  city: string;
  phones: string[];
  emails: string[];
  stretches: {
    until: string | null;
    off: string[];
    rules: (DeterministicRule | JudgementRule)[];
  }[];
  /** From a visitor's own file: there is no record, so contact details cannot be checked. */
  unknown?: boolean;
}

export interface Offer {
  id: string;
  name: string;
  terms: string[];
  prices: number[];
  discounts: number[];
  valid_from: string;
  valid_to: string | null;
  only_for: { regions: string[]; locations: string[] } | null;
}

export type NetworkRule = {
  id: string;
  severity: Severity;
  why: string;
  why_de: string | null;
  channels: string[] | null;
} & (
  | { type: "offers"; price_words: string[]; discount_words: string[] }
  | { type: "contact" }
  | { type: "location_name" }
  | { type: "required_details"; details: string[] }
);

export interface StatusRule {
  min_items: number;
  min_words: number;
  frequent_above: number;
}

export interface Network {
  name: string;
  brand: Brand;
  settings: { answer_within_days: Record<Severity, number>; status: StatusRule };
  channels: string[];
  shared_contacts: { phones: string[]; emails: string[] };
  rules: NetworkRule[];
  offers: Offer[];
  message: {
    texts: Record<Lang, Record<string, string>>;
    german: [string, string][];
    words: Record<string, string>;
  };
}

export interface Item {
  id: string;
  location: string;
  channel: string;
  date: string;
  url: string;
  lang: Lang;
  text: string;
}

export type State = "open" | "accepted" | "disputed" | "fixed" | "waived" | "withdrawn";
export type Action =
  "found" | "confirm" | "accept" | "dispute" | "fix" | "waive" | "withdraw" | "reopen";

export interface CaseEvent {
  on: string;
  action: Action;
  by: string;
  reason?: string;
  until?: string;
}

export interface CaseStatus {
  state: State;
  needsConfirmation: boolean;
  answerBy: string | null;
  overdue: boolean;
  waivedUntil: string | null;
  history: CaseEvent[];
}

export interface Case extends Finding {
  key: string;
  item: string;
  status: CaseStatus;
}

export interface Share {
  hits: number;
  total: number;
  low: number;
  high: number;
}

export type LocationStatus =
  | "nothing_checked"
  | "not_enough_data"
  | "none_found"
  | "none_confirmed"
  | "some_found"
  | "frequent";
export type Trend = "fewer" | "more" | "no_clear_change" | "not_enough_data" | "no_earlier_run";

export interface Period {
  from: string;
  to: string;
  items: Item[];
  modelFindings: (Finding & { item: string })[];
}

/** Findings of one period, before anybody decided anything. */
export type Checked = Omit<Case, "status">[];

export interface LocationView {
  place: Location;
  items: Item[];
  words: number;
  silentChannels: string[];
  share: Share | null;
  earlier: Share | null;
  status: LocationStatus;
  trend: Trend;
  openCases: number;
  toConfirm: number;
  cases: Case[];
}

export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const NEXT: Partial<Record<Action, State>> = {
  accept: "accepted",
  dispute: "disputed",
  fix: "fixed",
  waive: "waived",
  withdraw: "withdrawn",
  reopen: "open",
};
const ALLOWED: Record<State, Action[]> = {
  open: ["accept", "dispute", "fix", "waive", "withdraw"],
  accepted: ["dispute", "fix", "waive", "withdraw"],
  disputed: ["reopen", "waive", "withdraw"],
  fixed: ["reopen"],
  waived: ["reopen", "fix", "withdraw"],
  withdrawn: ["reopen"],
};
export const NEEDS_REASON: Action[] = ["dispute", "waive", "withdraw", "reopen"];

export function actionsFor(status: CaseStatus): Action[] {
  if (!status.needsConfirmation) return ALLOWED[status.state];
  return status.state === "open" ? ["confirm", "withdraw"] : ["reopen"];
}

export function statusOf(
  events: CaseEvent[],
  fromModel: boolean,
  days: number,
  today: string,
): CaseStatus {
  let state: State = "open";
  let needsConfirmation = fromModel;
  let start: string | null = null;
  let waivedUntil: string | null = null;
  for (const e of events) {
    if (e.action === "found") start = fromModel ? null : e.on;
    else if (e.action === "confirm") {
      needsConfirmation = false;
      start = e.on;
    } else {
      state = NEXT[e.action]!;
      waivedUntil = e.until ?? null;
      if (e.action === "reopen" && !needsConfirmation) start = e.on;
    }
  }
  if (state === "waived" && waivedUntil && today > waivedUntil) {
    state = "open";
    start = waivedUntil;
  }
  const runs = start !== null && (state === "open" || state === "accepted");
  const answerBy = runs ? addDays(start!, days) : null;
  return {
    state,
    needsConfirmation,
    answerBy,
    overdue: answerBy !== null && today > answerBy,
    waivedUntil,
    history: events,
  };
}

export function checkPeriod(period: Period, places: Location[], network: Network): Checked {
  const known = new Map(places.map((p) => [p.id, p]));
  return period.items.flatMap((item) => {
    const place = known.get(item.location)!;
    const seen = new Map<string, number>();
    return [
      ...matchItem(item.text, item.lang, item.date, item.channel, place, network),
      ...period.modelFindings.filter((f) => f.item === item.id),
    ]
      .sort((a, b) => a.start - b.start || a.end - b.end || (a.rule_id < b.rule_id ? -1 : 1))
      .map((f) => {
        const base = `${item.id}|${f.rule_id}|${f.quote}`;
        const n = (seen.get(base) ?? 0) + 1;
        seen.set(base, n);
        return { ...f, item: item.id, key: `${base}|${n}` };
      });
  });
}

const round = (n: number) => Number(n.toFixed(3));

/** Texts with a confirmed violation out of all texts, with the 95% Wilson interval. */
export function share(hits: number, total: number): Share | null {
  if (total === 0) return null;
  const z = 1.96;
  const p = hits / total;
  const middle = (p + (z * z) / (2 * total)) / (1 + (z * z) / total);
  const half =
    (z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))) / (1 + (z * z) / total);
  return {
    hits,
    total,
    low: hits === 0 ? 0 : round(middle - half),
    high: hits === total ? 1 : round(middle + half),
  };
}

export function locationStatus(
  s: Share | null,
  words: number,
  rule: StatusRule,
  toConfirm = 0,
): LocationStatus {
  if (!s) return "nothing_checked";
  if (s.total < rule.min_items || words < rule.min_words) return "not_enough_data";
  if (s.hits === 0) return toConfirm ? "none_confirmed" : "none_found";
  return s.low > rule.frequent_above ? "frequent" : "some_found";
}

export function compare(before: Share, now: Share): Trend {
  const p = now.hits / now.total;
  const q = before.hits / before.total;
  const low = p - q - Math.hypot(p - now.low, before.high - q);
  const high = p - q + Math.hypot(now.high - p, q - before.low);
  return low > 0 ? "more" : high < 0 ? "fewer" : "no_clear_change";
}

const counts = (c: Case) =>
  !c.status.needsConfirmation && ["open", "accepted", "fixed"].includes(c.status.state);

export interface Round {
  period: Period;
  checked: Checked;
}

export function viewLocation(
  place: Location,
  now: Round,
  earlier: Round | null,
  events: Record<string, CaseEvent[]>,
  today: string,
  network: Network,
  rule: StatusRule,
): LocationView {
  const read = ({ period, checked }: Round) => {
    const items = period.items.filter((i) => i.location === place.id);
    const ids = new Set(items.map((i) => i.id));
    const cases = checked
      .filter((f) => ids.has(f.item))
      .map((f): Case => {
        const found: CaseEvent = { on: period.to, action: "found", by: "brandcheck" };
        const days = network.settings.answer_within_days[f.severity];
        const history = [found, ...(events[f.key] ?? [])];
        return { ...f, status: statusOf(history, f.rule_type === "judgement", days, today) };
      });
    const hits = new Set(cases.filter(counts).map((c) => c.item)).size;
    const words = items.reduce((n, i) => n + countWords(i.text), 0);
    return { items, cases, words, share: share(hits, items.length) };
  };
  const a = read(now);
  const toConfirm = a.cases.filter(
    (c) => c.status.needsConfirmation && c.status.state === "open",
  ).length;
  const status = locationStatus(a.share, a.words, rule, toConfirm);
  const b = earlier && read(earlier);
  const thin = (s: LocationStatus) => s === "nothing_checked" || s === "not_enough_data";
  let trend: Trend = "no_earlier_run";
  if (b) {
    trend =
      !a.share || !b.share || thin(status) || thin(locationStatus(b.share, b.words, rule))
        ? "not_enough_data"
        : compare(b.share, a.share);
  }
  const used = new Set(a.items.map((i) => i.channel));
  return {
    place,
    items: a.items,
    words: a.words,
    silentChannels: place.channels.filter((c) => !used.has(c)),
    share: a.share,
    earlier: b?.share ?? null,
    status,
    trend,
    openCases: a.cases.filter(
      (c) => !c.status.needsConfirmation && ["open", "accepted"].includes(c.status.state),
    ).length,
    toConfirm,
    cases: a.cases,
  };
}

// --- The draft of a message. Nothing is sent. ------------------------------------------------

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (_, name: string) => values[name] ?? "");

function inGerman(message: string, network: Network): string {
  const amount = /^(.+ is not on the current offer list\.) (.+)$/.exec(message);
  if (amount) return `${inGerman(amount[1]!, network)} ${inGerman(amount[2]!, network)}`;
  for (const [pattern, german] of network.message.german) {
    const found = new RegExp(pattern, "s").exec(message);
    if (!found) continue;
    let values = found.slice(1);
    if (pattern.startsWith("^Missing")) {
      values = [
        values[0]!
          .split(", ")
          .map((w) => network.message.words[w]!)
          .join(", "),
      ];
    }
    values = values.map((v) => v.replace(/^(\d{4})-(\d\d)-(\d\d)$/, "$3.$2.$1"));
    return fill(german, Object.fromEntries(values.map((v, i) => [String(i + 1), v])));
  }
  return message;
}

export function reasonFor(ruleId: string, place: Location, network: Network, lang: Lang): string {
  const all = [
    ...place.stretches.flatMap((s) => s.rules),
    ...network.brand.rules,
    ...network.rules,
  ];
  const rule = all.find((r) => r.id === ruleId);
  return (lang === "de" ? rule?.why_de : null) || rule?.why || "";
}

export function draftMessage(
  view: LocationView,
  period: Period,
  network: Network,
  lang: Lang,
): string {
  const t = network.message.texts[lang];
  const day = (d: string) => (lang === "de" ? d.split("-").reverse().join(".") : d);
  const base = {
    name: view.place.name,
    start: day(period.from),
    end: day(period.to),
    items: String(view.items.length),
  };
  const points = view.cases.filter(
    (c) => !c.status.needsConfirmation && ["open", "accepted"].includes(c.status.state),
  );
  const lines = [fill(t.subject!, base), "", fill(t.hello!, base), ""];
  if (!points.length) return [...lines, fill(t.nothing!, base), "", t.bye].join("\n") + "\n";
  lines.push(fill(t.intro!, base), "");
  points.forEach((c, i) => {
    const item = view.items.find((x) => x.id === c.item)!;
    const where = { quote: c.quote, day: day(item.date), channel: item.channel };
    lines.push(`${i + 1}. ${fill((c.quote ? t.words : t.whole)!, where)}`);
    if (item.url) lines.push(`   ${item.url}`);
    const message = lang === "de" ? inGerman(c.message, network) : c.message;
    lines.push(`   ${fill(t.rule!, { rule: c.rule_id, message })}`);
    lines.push(`   ${fill(t.why!, { why: reasonFor(c.rule_id, view.place, network, lang) })}`);
    if (c.status.answerBy) lines.push(`   ${fill(t.answer!, { day: day(c.status.answerBy) })}`);
    lines.push("");
  });
  return [...lines, t.fair, "", t.bye].join("\n") + "\n";
}
