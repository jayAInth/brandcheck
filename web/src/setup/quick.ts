/** One text checked while somebody writes: which rules count, and where the remarks are now. */
import type { Lang, Location, Network } from "../engine/types";
import { byPlace, checkText, safeRewrite, type Shown } from "./results";
import { build, type Draft, newDraft, putRule } from "./rules";
import { say } from "./words";
import { blankLocation, emptyWork } from "./work";

export interface QuickForm {
  text: string;
  avoid: string;
  names: string;
  form: "" | "du" | "Sie";
  longest: string;
  tone: string;
  /** Which rules count: the ones typed here, the visitor's set-up, or an example's. */
  use: "" | "here" | "own" | string;
  place: string;
  /** Remarks the visitor put away, by key. */
  dismissed: string[];
}
export const EMPTY: QuickForm = {
  text: "",
  avoid: "",
  names: "",
  form: "",
  longest: "25",
  tone: "",
  use: "",
  place: "",
  dismissed: [],
};
export type RuleField = "avoid" | "names" | "longest" | "tone";

/** The few fields of the page as ordinary rules, so that they can be kept. */
export function networkOf(f: QuickForm, lang: Lang) {
  const t = say(lang);
  const drafts: Draft[] = [];
  if (f.avoid.trim()) {
    const terms = f.avoid.split(/[,;\n]/).map((term) => ({ term, use: "" }));
    drafts.push({ ...newDraft("banned_terms", t), terms });
  }
  if (f.names.trim()) drafts.push({ ...newDraft("naming", t), names: f.names });
  if (f.form) drafts.push({ ...newDraft("address", t), form: f.form });
  if (f.longest.trim()) drafts.push({ ...newDraft("sentence_length", t), maxWords: f.longest });
  if (f.tone.trim()) drafts.push({ ...newDraft("judgement", t), tone: f.tone });
  let network: Network = emptyWork().network;
  const errors: Partial<Record<RuleField, string>> = {};
  for (const d of drafts) {
    const made = build(d, network, t);
    if ("rule" in made) network = putRule(network, made.rule);
    else {
      const field = {
        banned_terms: "avoid",
        naming: "names",
        sentence_length: "longest",
        judgement: "tone",
      }[d.kind as "naming"] as RuleField;
      errors[field] = Object.values(made.errors)[0];
    }
  }
  return { network, errors };
}

const NOWHERE = blankLocation("this-text", "-", "de");

/** Without a location there is nothing to compare contact details with. */
export function scopeOf(
  network: Network,
  chosen?: Location,
): { network: Network; place: Location } {
  if (chosen) return { network, place: chosen };
  const rules = network.rules.filter((r) => r.type === "offers");
  return { network: { ...network, rules, changes: [] }, place: NOWHERE };
}

export type Remark = Shown & { key: string };

/** A key that survives edits elsewhere in the text: rule, words, and which of the same ones. */
export function keyed(findings: Shown[]): Remark[] {
  const seen = new Map<string, number>();
  return [...findings].sort(byPlace).map((f) => {
    const base = `${f.rule_id}|${f.quote}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { ...f, key: `${base}|${n}` };
  });
}

/**
 * Remarks were made for an earlier version of the text: those about tone always, the others for a
 * moment while somebody types. They move along with their words. One whose words were changed is
 * gone, because it no longer has any evidence.
 */
export function follow(findings: Shown[], before: string, after: string): Shown[] {
  if (before === after) return findings;
  const most = Math.min(before.length, after.length);
  let start = 0;
  while (start < most && before[start] === after[start]) start++;
  let end = 0;
  while (end < most - start && before.at(-1 - end) === after.at(-1 - end)) end++;
  const last = before.length - end;
  const by = after.length - before.length;
  const move = <X extends { start: number; end: number }>(x: X): X | null => {
    if (x.end <= start) return x;
    return x.start >= last ? { ...x, start: x.start + by, end: x.end + by } : null;
  };
  return findings.flatMap((f) => {
    const moved = move(f);
    return moved ? [{ ...moved, fix: f.fix && move(f.fix) }] : [];
  });
}

/** What the card offers: a ready-made fix, or a wording from the AI service that breaks no rule. */
export function offerFor(
  text: string,
  f: Shown,
  scope: { lang: Lang; today: string; place: Location; network: Network },
): { start: number; end: number; replacement: string; fromModel: boolean } | null {
  if (f.fix) return { ...f.fix, fromModel: false };
  const check = (x: string) =>
    checkText(x, scope.lang, scope.today, "other", scope.place, scope.network);
  const rewrite = safeRewrite(text, f, check);
  return rewrite ? { start: f.start, end: f.end, replacement: rewrite, fromModel: true } : null;
}

/** A few words around a change, cut at spaces. */
export function around(text: string, start: number, end: number, most = 28): [string, string] {
  let a = Math.max(0, start - most);
  while (a > 0 && a < start && !/\s/.test(text[a - 1]!)) a++;
  let b = Math.min(text.length, end + most);
  while (b < text.length && b > end && !/\s/.test(text[b]!)) b--;
  return [
    (a > 0 ? "… " : "") + text.slice(a, start).trimStart(),
    text.slice(end, b).trimEnd() + (b < text.length ? " …" : ""),
  ];
}
