"use client";
import { useMemo, useState } from "react";
import type { Action, CaseEvent, LocationView } from "@/engine/network";
import { findAll, monthsOf, overviewOf, planTone } from "@/setup/results";
import { change, useStore } from "@/setup/store";
import { plural, type T } from "@/setup/words";
import { month as monthName } from "./parts";

export function useOverview() {
  const store = useStore();
  const { work, today } = store;
  const { network, texts, tone } = work;
  const [chosen, setMonth] = useState("");
  const months = useMemo(() => monthsOf(texts), [texts]);
  const month = months.includes(chosen) ? chosen : "";
  // Decisions change often and cannot change what was found.
  const found = useMemo(
    () => findAll({ network, texts, tone, decisions: {} }),
    [network, texts, tone],
  );
  const overview = useMemo(
    () => overviewOf(work, found, month, today),
    [work, found, month, today],
  );
  const plan = useMemo(
    () => planTone({ network, texts, tone, decisions: {} }, overview.period.items),
    [network, texts, tone, overview.period.items],
  );
  return { ...store, months, month, setMonth, overview, plan };
}
export type OverviewData = ReturnType<typeof useOverview>;

export function decide(key: string, action: Action, today: string, by: string, reason = "") {
  const event: CaseEvent = { on: today, action, by, ...(reason && { reason }) };
  change((w) => ({
    ...w,
    decisions: { ...w.decisions, [key]: [...(w.decisions[key] ?? []), event] },
  }));
}
export function takeBack(key: string) {
  change((w) => {
    const { [key]: events = [], ...rest } = w.decisions;
    const left = events.slice(0, -1);
    return { ...w, decisions: left.length ? { ...rest, [key]: left } : rest };
  });
}

/** What was looked at, and what that allows to say. Three different answers, never mixed. */
export function verdict(v: LocationView, t: T): string {
  const answered = v.cases.length - v.openCases - v.toConfirm;
  if (v.status === "nothing_checked") return t("Nothing checked", "Nichts geprüft");
  const parts: string[] = [];
  if (v.openCases) parts.push(t(`${v.openCases} to fix`, `${v.openCases} zu ändern`));
  if (v.toConfirm) parts.push(t(`${v.toConfirm} to confirm`, `${v.toConfirm} zu bestätigen`));
  if (parts.length) return parts.join(", ");
  if (answered) return t("Everything answered", "Alles beantwortet");
  if (v.status === "not_enough_data") {
    return t("Nothing found, too little to judge", "Nichts gefunden, zu wenig für ein Urteil");
  }
  return t("No problems found", "Nichts gefunden");
}

export const checkedAmount = (v: LocationView, t: T) =>
  v.items.length
    ? `${plural(v.items.length, t("text", "Text"), t("texts", "Texte"))}, ${plural(v.words, t("word", "Wort"), t("words", "Wörter"))}`
    : t("no texts", "keine Texte");

export const periodName = (d: OverviewData) =>
  d.month ? monthName(d.month, d.lang) : d.t("all texts", "alle Texte");
