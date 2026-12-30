/** One text, checked while somebody writes. */
import { describe, expect, it } from "vitest";
import { applyEdit } from "@/engine/offsets";
import type { Finding } from "@/engine/types";
import { around, EMPTY, follow, keyed, networkOf, offerFor, scopeOf } from "@/setup/quick";
import { checkText } from "@/setup/results";

const words = (text: string, quote: string, more: object = {}): Finding & { rewrite?: string } => {
  const start = text.indexOf(quote);
  return {
    rule_id: "tone",
    rule_type: "judgement",
    severity: "warning",
    confidence: "high",
    start,
    end: start + quote.length,
    quote,
    message: "",
    fix: null,
    ...more,
  };
};
const seen = (text: string, all: Finding[]) => all.map((f) => text.slice(f.start, f.end));

describe("remarks about tone follow the text", () => {
  const before = "One. Two is bad. Three.";
  const all = [words(before, "One."), words(before, "Two is bad."), words(before, "Three.")];

  it("moves with words before it and stays with words after it", () => {
    for (const after of ["Zero. " + before, before + " Four.", "One, or 1. Two is bad. Three!"]) {
      const left = follow(all, before, after);
      expect(left.every((f) => after.slice(f.start, f.end) === f.quote)).toBe(true);
    }
    expect(seen("Zero. " + before, follow(all, before, "Zero. " + before))).toHaveLength(3);
  });
  it("is gone when its own words were changed or removed", () => {
    expect(follow(all, before, "One. Two is good. Three.").map((f) => f.quote)).toEqual([
      "One.",
      "Three.",
    ]);
    expect(follow(all, before, "")).toEqual([]);
  });
  it("takes a ready-made fix along, also one at another place", () => {
    const text = "Range is 70 km.";
    const note = { start: text.length, end: text.length, replacement: " Depends on load." };
    const f = words(text, "Range", { fix: note });
    const after = "New: " + text;
    const [moved] = follow([f], text, after);
    expect(applyEdit(after, moved!.fix!)).toBe("New: Range is 70 km. Depends on load.");
  });
  it("does not mix up the same word twice", () => {
    const text = "bad bad";
    const second = { ...words(text, "bad"), start: 4, end: 7 };
    const [f] = follow([second], text, "bad very bad");
    expect([f!.start, f!.end]).toEqual([9, 12]);
  });
  it("never points at other words, whatever is typed", () => {
    let text = "a bad day, a bad week, a bad year";
    let marks: Finding[] = [words(text, "bad day"), words(text, "bad year")];
    let n = 7;
    const next = (below: number) => (n = (n * 1103515245 + 12345) % 2147483648) % below;
    for (let i = 0; i < 500; i++) {
      const at = next(text.length + 1);
      const to = applyEdit(text, {
        start: at,
        end: Math.min(text.length, at + next(3)),
        replacement: ["", "a", "bad ", "😀", " "][next(5)]!,
      });
      marks = follow(marks, text, to);
      text = to;
      for (const f of marks) expect(text.slice(f.start, f.end)).toBe(f.quote);
    }
  });
});

it("a dismissed remark stays dismissed when the text before it grows", () => {
  const { network } = networkOf({ ...EMPTY, avoid: "gratis" }, "de");
  const scope = scopeOf(network);
  const keys = (text: string) =>
    keyed(checkText(text, "de", "2026-12-01", "other", scope.place, scope.network)).map(
      (r) => r.key,
    );
  expect(keys("Heute ist es gratis.")).toEqual(keys("gratis."));
  expect(new Set(keys("gratis und gratis")).size).toBe(2);
});

it("offers the fix of a rule, or a wording that breaks no rule", () => {
  const { network } = networkOf({ ...EMPTY, avoid: "gratis", names: "WendelBox" }, "de");
  const scope = { ...scopeOf(network), lang: "de" as const, today: "2026-12-01" };
  const text = "Die wendel-box ist da. Peinlich.";
  const [name] = checkText(text, "de", scope.today, "other", scope.place, scope.network);
  expect(applyEdit(text, offerFor(text, name!, scope)!)).toBe("Die WendelBox ist da. Peinlich.");
  const tone = (rewrite: string) => offerFor(text, words(text, "Peinlich.", { rewrite }), scope);
  expect(tone("Willkommen.")).toMatchObject({ replacement: "Willkommen.", fromModel: true });
  expect(tone("Alles gratis.")).toBeNull();
  expect(offerFor(text, words(text, "Peinlich."), scope)).toBeNull();
});

it("contact details and local exceptions need a location", () => {
  const { network } = networkOf(EMPTY, "en");
  const rule = {
    id: "contact",
    severity: "error",
    why: "x",
    why_de: null,
    channels: null,
  } as const;
  const full = { ...network, rules: [{ ...rule, type: "contact" as const }] };
  expect(scopeOf(full).network.rules).toEqual([]);
});

it("shows a few whole words around a change", () => {
  const text =
    "The first words are far away and the second words are near, and all the others are far away again.";
  const [a, b] = around(text, text.indexOf("near"), text.indexOf("near") + 4);
  expect(a).toMatch(/^… \w/);
  expect(b).toMatch(/ …$/);
  expect(text).toContain(a.slice(2).trim());
  expect(around("ab", 0, 2)).toEqual(["", ""]);
});
