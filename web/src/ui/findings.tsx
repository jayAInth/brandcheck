"use client";
/** A text with marked words, and what is wrong with them. */
import { ArrowRight } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { changesFor } from "@/engine/local";
import { inGerman } from "@/engine/message";
import type { Lang, Location, Network } from "@/engine/types";
import type { Shown } from "@/setup/results";
import { useT } from "@/setup/store";
import { type AnyRule, describe, type Kind, KINDS, SEVERITY } from "@/setup/words";

export const isTone = (f: Shown) => f.rule_type === "judgement";
/** The colour family of a remark: what code found, by weight, and what a person has to confirm. */
export const familyOf = (f: Shown) => (isTone(f) ? "tone" : f.severity);
const WEIGHT = { error: 3, warning: 2, info: 1 };

type Piece = { start: number; words: string; here: number[]; ends: number[] };
export function pieces(text: string, findings: Shown[]): Piece[] {
  const cuts = new Set([0, text.length]);
  for (const f of findings) cuts.add(f.start).add(f.end);
  const at = [...cuts].sort((a, b) => a - b);
  return at.slice(0, -1).map((start, i) => {
    const end = at[i + 1]!;
    const all = findings.map((_, k) => k);
    const here = all.filter((k) => {
      const f = findings[k]!;
      return f.start <= start && f.end >= end && f.end > f.start;
    });
    return {
      start,
      words: text.slice(start, end),
      here,
      ends: here.filter((k) => findings[k]!.end === end),
    };
  });
}
export const heaviest = (findings: Shown[]) =>
  findings.reduce((a, b) => {
    const w = (f: Shown) => WEIGHT[f.severity] + (isTone(f) ? 0 : 0.5);
    return w(b) > w(a) ? b : a;
  });

/** Numbers tie each mark to its entry in the list, so nothing depends on colour. */
export function Marked({ text, lang, findings }: { text: string; lang: Lang; findings: Shown[] }) {
  return (
    <div className="marked" lang={lang}>
      {pieces(text, findings).map(({ start, words, here, ends }) =>
        here.length ? (
          <mark key={start} className={familyOf(heaviest(here.map((k) => findings[k]!)))}>
            {words}
            {ends.length > 0 && <sup>{ends.map((k) => k + 1).join(", ")}</sup>}
          </mark>
        ) : (
          <Fragment key={start}>{words}</Fragment>
        ),
      )}
    </div>
  );
}

export function ruleById(id: string, n: Network, place?: Location): AnyRule | undefined {
  const local = place ? changesFor(place, n).flatMap((c) => c.add) : [];
  return [...n.brand.rules, ...n.rules, ...local].find((r) => r.id === id);
}

export function useSays() {
  const { t, lang } = useT();
  return {
    message: (f: Shown) => (lang === "de" ? inGerman(f.message) : f.message),
    kind: (f: Shown) => t(...KINDS[f.rule_type as Kind].name),
    weight: (f: Shown) =>
      isTone(f)
        ? t("For a person to confirm", "Bitte von einem Menschen prüfen")
        : t(...SEVERITY[f.severity]),
    /** The rule in the company's words, and why it is there. */
    rule: (f: Shown, n: Network, place?: Location) => {
      const rule = ruleById(f.rule_id, n, place);
      if (!rule) return "";
      const why = (lang === "de" ? rule.why_de : null) || rule.why;
      const what =
        isTone(f) || f.rule_type === "location_name"
          ? `${describe(rule, n, t)}. `.replace("..", ".")
          : "";
      return what + why;
    },
  };
}

export const clip = (s: string, most = 160) => (s.length > most ? `${s.slice(0, most)}…` : s);

/** The old words struck out, then the new ones. */
export function Change({
  f,
  rewrite,
  children,
}: {
  f: Shown;
  rewrite?: string | null;
  children?: ReactNode;
}) {
  const { t } = useT();
  const added = f.fix && f.fix.start === f.fix.end;
  const to = (added ? f.fix!.replacement.replace(/^[.\s]+/, "") : f.fix?.replacement) ?? rewrite;
  if (!to && !f.quote) return null;
  return (
    <p className="change">
      {added ? (
        <span className="quiet">{t("Add:", "Ergänzen:")}</span>
      ) : (
        to && f.quote && <del>{clip(f.quote)}</del>
      )}
      {!to && !f.message.includes(f.quote) && <q>{clip(f.quote)}</q>}
      {to && !added && f.quote && <ArrowRight role="img" aria-label={t("becomes", "wird zu")} />}
      {to && <ins>{to}</ins>}
      {children}
    </p>
  );
}

/** One finding in a list that is only read. */
export function FindingItem({
  f,
  number,
  network,
  place,
}: {
  f: Shown;
  number: number;
  network: Network;
  place?: Location;
}) {
  const { t } = useT();
  const says = useSays();
  return (
    <li className={`finding ${familyOf(f)}`}>
      <span className="number">{number}</span>
      <div>
        <p className="says">{says.message(f)}</p>
        <Change f={f} />
        <p className="quiet">
          {says.weight(f)} · {says.kind(f)}
          {ruleById(f.rule_id, network, place) &&
            `. ${t("Your rule:", "Ihre Regel:")} ${says.rule(f, network, place)}`}
        </p>
      </div>
    </li>
  );
}
