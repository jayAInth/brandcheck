// @vitest-environment node
/** The same fixtures as tests/test_matcher.py, so both engines have to agree. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { brands } from "../src/data";
import { detectLanguage, matchRules } from "../src/engine/matcher";
import { applyEdit, convertFinding, toCodePoints } from "../src/engine/offsets";
import type { Brand, DeterministicRule, Lang } from "../src/engine/types";

const read = (name: string) =>
  JSON.parse(readFileSync(new URL(`../../fixtures/${name}`, import.meta.url), "utf8"));

interface Case {
  name: string;
  lang: Lang;
  rule: Partial<DeterministicRule>;
  marked: string;
  fixed?: string;
}
type Row = [string, number, number, string, [number, number, string] | null];
interface Sample {
  text: string;
  lang: Lang;
  findings: Record<string, Row[]>;
}

function unmark(marked: string) {
  const spans: [number, number][] = [];
  let text = "";
  for (const part of marked.split(/(\[\[[^]*?\]\])/)) {
    const body = part.startsWith("[[") ? part.slice(2, -2) : part;
    if (body !== part) spans.push([text.length, text.length + body.length]);
    text += body;
  }
  return { text, spans };
}

function brandWith(rule: Case["rule"]): Brand {
  const base = { id: "rule", why: "test", severity: "warning", lang: ["de", "en"], allow_in: [] };
  return {
    id: "t",
    name: "T",
    version: "1.0.0",
    about: "",
    rules: [{ ...base, ...rule }],
  } as Brand;
}

describe("hand-written fixtures", () => {
  it.each((read("rules.json").cases as Case[]).map((c) => [c.name, c] as const))("%s", (_, c) => {
    const { text, spans } = unmark(c.marked);
    const findings = matchRules(text, brandWith(c.rule), c.lang);
    expect(findings.map((f) => [f.start, f.end])).toEqual(spans);
    const fixed = findings
      .flatMap((f) => f.fix ?? [])
      .sort((a, b) => b.start - a.start)
      .reduce(applyEdit, text);
    expect(fixed).toBe(c.fixed ?? text);
  });
});

describe("same answer as Python", () => {
  const samples = read("parity.json") as Sample[];
  it.each(brands.map((b) => [b.id, b] as const))("%s", (_, brand) => {
    expect(samples.length).toBeGreaterThan(300);
    for (const { text, lang, findings } of samples) {
      expect(detectLanguage(text), text).toBe(lang);
      const rows = matchRules(text, brand, lang)
        .map((f) => convertFinding(text, f, toCodePoints))
        .map((f) => [
          f.rule_id,
          f.start,
          f.end,
          f.message,
          f.fix && [f.fix.start, f.fix.end, f.fix.replacement],
        ]);
      expect(rows, text).toEqual(findings[brand.id]);
    }
  });
});
