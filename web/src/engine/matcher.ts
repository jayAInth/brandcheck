/**
 * Deterministic rules in the browser. Same logic as src/brandcheck/matcher.py, and both sides
 * run fixtures/rules.json and fixtures/parity.json. Offsets here are UTF-16 units, as the DOM
 * counts them. Python counts code points: convert with offsets.ts.
 */
import type { Brand, DeterministicRule, Edit, Finding, Lang, Rule } from "./types";

export type Span = [number, number];
type Hit = { span: Span; message: string; fix: Edit | null };

export const W = "[\\p{L}\\p{N}_\\u0300-\\u036f]";
export const S = "[ \\t\\n\\r\\u00a0\\u202f]";
const NS = "[^ \\t\\n\\r\\u00a0\\u202f]";
const INVISIBLE = "[\\u00ad\\u200b]?";
const SPACE = " \t\n\r\u00a0\u202f";

const ADDRESSES = new RegExp(
  `https?://${NS}+|www\\.${NS}+` +
    `|${W}(?:${W}|[.+\\-])*@${W}(?:${W}|[.\\-])*` +
    `|(?<!${W})@${W}+` +
    `|(?<!${W})${W}(?:${W}|-)*(?:\\.${W}(?:${W}|-)*)*\\.(?:de|com|org|net|eu|io|example)(?!${W})(?:/${NS}*)?`,
  "giu",
);
const HASHTAGS = new RegExp(`#${W}+`, "gu");
export const WORDS = new RegExp(`${W}+(?:[\\-'’.,:/]${W}+)*`, "gu");
const BLOCK_BREAK = /\n[ \t]*\n|\n(?=[ \t]*(?:[-*•]|#{1,6}|\p{Nd}+[.)])[ \t])|(?<=\n)(?=#)/gu;
const HEADING = /(?<![^\n])#{1,6}[ \t][^\n]*\n/gu;
const SENTENCE_END = new RegExp(`([.!?…]+)["'”“’»«)\\]]*(?=${S})`, "gu");
const LAST_TOKEN = new RegExp(`${NS}+$`, "u");
const OPENERS = "\"'„“”‚‘»«([*_-–—";
const ABBREVIATIONS = new Set(
  (
    "bzw ca dr etc evtl ggf inkl max min mio mrd nr prof str tel usw vgl zzgl " +
    "z.b d.h u.a i.d.r o.ä e.g i.e mr mrs ms vs approx inc ltd st"
  ).split(" "),
);
const FORMAL = new RegExp(`(?<!${W})(?:Sie|Ihnen|Ihr(?:e[mnrs]?)?)(?!${W})`, "gu");
const INFORMAL = new RegExp(
  `(?<!${W})(?:du|dich|dir|dein(?:e[mnrs]?)?|euch|euer|eure[mnrs]?)(?!${W})`,
  "giu",
);
const GERMAN = new Set(
  (
    "der die das und ist nicht mit für auf ein eine einen dein deine du sie ihr ihre wir von zu " +
    "im den dem sich auch bei oder als wie nur noch ohne unter jetzt"
  ).split(" "),
);
const ENGLISH = new Set(
  (
    "the and is not with for on a an your you we of to in it that or as how only still without " +
    "under now are be from our this at"
  ).split(" "),
);

const trimStart = (s: string, chars: string) => {
  let i = 0;
  while (i < s.length && chars.includes(s[i]!)) i++;
  return s.slice(i);
};
const trimEnd = (s: string, chars: string) => {
  let i = s.length;
  while (i > 0 && chars.includes(s[i - 1]!)) i--;
  return s.slice(0, i);
};

export function detectLanguage(text: string): Lang {
  const words = (text.normalize("NFC").match(WORDS) ?? []).map((w) => w.toLowerCase());
  const count = (test: (w: string) => boolean) => words.filter(test).length;
  const german = count((w) => GERMAN.has(w)) + count((w) => /[äöüß]/.test(w));
  return german > count((w) => ENGLISH.has(w)) ? "de" : "en";
}

const escape = (s: string) => s.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");

function char(c: string): string {
  if ("-‐‑".includes(c)) return "[\\-\\u2010\\u2011]";
  if ("'’".includes(c)) return "['’]";
  const parts = c.normalize("NFD");
  return parts === c ? escape(c) : `(?:${escape(c)}|${escape(parts)})`;
}

export const phrase = (text: string) =>
  text
    .split(/\s+/u)
    .filter(Boolean)
    .map((w) => [...w].map(char).join(INVISIBLE))
    .join(`${S}+`);

export function term(value: string): RegExp {
  const openEnd = value.endsWith("*");
  const body = phrase(value.replace(/\*+$/, "").normalize("NFC"));
  const edge = /^[\p{L}\p{N}]/u.test(value) ? `(?<!${W})` : "";
  return new RegExp(edge + body + (openEnd ? `${W}*` : `(?!${W})`), "giu");
}

function namePattern(name: string): RegExp {
  const gap = "[ \\u00a0\\u00ad\\u200b_\\u2010\\u2011\\-]?";
  const letters = [...name.normalize("NFC")].filter((c) => !" -".includes(c)).map(char);
  return new RegExp(`(?<!${W})${letters.join(gap)}(?=s?(?!${W}))`, "giu");
}

const overlaps = (a: Span, spans: Span[]) => spans.some(([s, e]) => a[0] < e && s < a[1]);

export const spans = (pattern: RegExp, text: string, skip: Span[] = []): Span[] =>
  [...text.matchAll(pattern)]
    .map((m): Span => [m.index, m.index + m[0].length])
    .filter((s) => !overlaps(s, skip));

function startsSentence(rest: string): boolean {
  const first = [...trimStart(rest, SPACE + OPENERS).slice(0, 2)][0] ?? "";
  return /^[\p{Lu}\p{Nd}]$/u.test(first);
}

function isAbbreviation(before: string, lang: Lang): boolean {
  const token = trimStart(LAST_TOKEN.exec(before)?.[0] ?? "", OPENERS).toLowerCase();
  if (ABBREVIATIONS.has(token) || /^\p{L}$/u.test(token)) return true;
  return lang === "de" && /^\p{Nd}{1,2}$/u.test(token);
}

export function sentences(text: string, lang: Lang): Span[] {
  const cuts = new Set([0, text.length]);
  for (const [, end] of [...spans(BLOCK_BREAK, text), ...spans(HEADING, text)]) cuts.add(end);
  for (const m of text.matchAll(SENTENCE_END)) {
    const end = m.index + m[0].length;
    if (!startsSentence(text.slice(end))) continue;
    if (m[1] === "." && isAbbreviation(text.slice(0, m.index), lang)) continue;
    cuts.add(end);
  }
  const ordered = [...cuts].sort((a, b) => a - b);
  const result: Span[] = [];
  for (let i = 0; i + 1 < ordered.length; i++) {
    let start = ordered[i]!;
    let end = ordered[i + 1]!;
    while (start < end && SPACE.includes(text[start]!)) start++;
    while (end > start && SPACE.includes(text[end - 1]!)) end--;
    if (start < end) result.push([start, end]);
  }
  return result;
}

const upperFirst = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);

function run(rule: DeterministicRule, text: string, lang: Lang): Hit[] {
  const addresses = spans(ADDRESSES, text);
  const hits: Hit[] = [];
  switch (rule.type) {
    case "banned_terms": {
      const skip = [...addresses, ...rule.allow_in.flatMap((p) => spans(term(p), text))];
      for (const item of rule.terms) {
        for (const [start, end] of spans(term(item.term), text, skip)) {
          const quote = text.slice(start, end);
          if (!item.use) {
            const message = `"${quote}" is on the list of words to avoid.`;
            hits.push({ span: [start, end], message, fix: null });
            continue;
          }
          const replacement = /^\p{Lu}/u.test(quote) ? upperFirst(item.use) : item.use;
          hits.push({
            span: [start, end],
            message: `Write "${item.use}" instead of "${quote}".`,
            fix: item.term.endsWith("*") ? null : { start, end, replacement },
          });
        }
      }
      return hits;
    }
    case "required_text": {
      if (rule.any_of.some((t) => spans(term(t), text).length)) return [];
      const triggers = rule.when.flatMap((t) => spans(term(t), text, addresses));
      if (!triggers.length) return [];
      const span = triggers.sort((a, b) => a[0] - b[0] || a[1] - b[1])[0]!;
      const note = rule.any_of[0]!;
      const body = trimEnd(text, SPACE);
      const gap = /[.!?…]$/u.test(body) ? " " : ". ";
      const fix = { start: body.length, end: body.length, replacement: gap + note };
      const quote = text.slice(...span);
      return [{ span, message: `"${quote}" needs this note in the same text: "${note}"`, fix }];
    }
    case "naming": {
      const taken: Span[] = [...addresses, ...spans(HASHTAGS, text)];
      const names = [...rule.names].sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
      for (const name of names) {
        for (const span of spans(namePattern(name), text, taken)) {
          taken.push(span);
          if (text.slice(...span) === name) continue;
          const fix = { start: span[0], end: span[1], replacement: name };
          hits.push({ span, message: `The name is written "${name}".`, fix });
        }
      }
      return hits;
    }
    case "sentence_length":
      for (const span of sentences(text, lang)) {
        const count = spans(WORDS, text.slice(...span)).length;
        if (count > rule.max_words) {
          hits.push({
            span,
            message: `${count} words. The limit is ${rule.max_words}.`,
            fix: null,
          });
        }
      }
      return hits;
    case "address": {
      const message = `This brand says "${rule.form}".`;
      const found = spans(rule.form === "Sie" ? INFORMAL : FORMAL, text, addresses);
      if (rule.form === "du") {
        const starts = sentences(text, lang);
        const atStart = (position: number) => {
          const before = trimEnd(text.slice(0, position), SPACE + OPENERS);
          return before.endsWith(":") || starts.some(([s]) => s <= position && before.length <= s);
        };
        if (found.every(([start]) => atStart(start))) return [];
      }
      return found.map((span) => ({ span, message, fix: null }));
    }
    case "character_limit": {
      let seen = 0;
      for (const span of spans(new RegExp(`(?:${escape(rule.char)})+`, "gu"), text)) {
        seen += [...text.slice(...span)].length;
        if (seen <= rule.max) continue;
        const fix = rule.char === "!" ? { start: span[0], end: span[1], replacement: "." } : null;
        hits.push({ span, message: `At most ${rule.max} "${rule.char}" per text.`, fix });
      }
      return hits;
    }
  }
}

/** Drafts wait for a person. Rules without an approval block were written by hand. */
export const active = (rule: Rule) => !rule.approval || rule.approval.status === "approved";

export function matchRules(text: string, brand: Brand, lang: Lang): Finding[] {
  return brand.rules
    .filter(
      (r): r is DeterministicRule => r.type !== "judgement" && active(r) && r.lang.includes(lang),
    )
    .flatMap((rule) =>
      run(rule, text, lang).map(({ span: [start, end], message, fix }): Finding => ({
        rule_id: rule.id,
        rule_type: rule.type,
        severity: rule.severity,
        confidence: "exact",
        start,
        end,
        quote: text.slice(start, end),
        message,
        fix,
      })),
    )
    .sort(
      (a, b) =>
        a.start - b.start ||
        a.end - b.end ||
        (a.rule_id < b.rule_id ? -1 : a.rule_id > b.rule_id ? 1 : 0),
    );
}
