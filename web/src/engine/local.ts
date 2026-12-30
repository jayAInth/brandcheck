/** Which rules apply to one location on one day, and who may change them. Same as network.py. */
import type { Brand, Change, Location, Network, Rule, RuleSettings, Severity } from "./types";

const SEVERITIES: Severity[] = ["info", "warning", "error"];
const covers = (change: Change, place: Location) =>
  change.for.region ? change.for.region === place.region : change.for.location === place.id;

export function changesFor(place: Location, network: Network): Change[] {
  return network.changes.filter((c) => covers(c, place));
}

/** The rule with new settings, or null if it is switched off. */
export function applySettings(rule: Rule, set: RuleSettings): Rule | null {
  if (set.off) return null;
  const { off: _, ...all } = set;
  const changes = Object.entries(all).filter(([, v]) => v !== null);
  const foreign = changes.filter(([k]) => !(k in rule)).map(([k]) => k);
  if (foreign.length) {
    throw new Error(`rule ${rule.id} (${rule.type}) has no setting ${foreign.join(", ")}`);
  }
  return { ...rule, ...Object.fromEntries(changes) } as Rule;
}

/** In which ways the new rule lets more through than the old one. */
export function loosened(old: Rule, now: Rule | null): string[] {
  if (!now) return ["off"];
  const ways: string[] = [];
  const a = old as unknown as Record<string, unknown>;
  const b = now as unknown as Record<string, unknown>;
  if (SEVERITIES.indexOf(now.severity) < SEVERITIES.indexOf(old.severity)) ways.push("severity");
  for (const k of ["max_words", "max"]) if (Number(b[k] ?? 0) > Number(a[k] ?? 0)) ways.push(k);
  for (const k of ["any_of", "allow_in"]) {
    const before = (a[k] ?? []) as string[];
    if (((b[k] ?? []) as string[]).some((x) => !before.includes(x))) ways.push(k);
  }
  return ways;
}

/** Only the location's own name, so that its report does not mention its neighbours. */
function nameRules(network: Network, place: Location): Rule[] {
  return network.rules.flatMap((own): Rule[] => {
    if (own.type !== "location_name") return [];
    const { id, severity, why, why_de } = own;
    const base = {
      id,
      severity,
      why,
      why_de,
      lang: ["de", "en"] as Rule["lang"],
      adjustable: false,
    };
    const old = place.former_names.map((term) => ({ term, use: place.name }));
    return [
      { ...base, type: "naming", names: [place.name] },
      ...(old.length ? [{ ...base, type: "banned_terms" as const, terms: old, allow_in: [] }] : []),
    ];
  });
}

export function brandFor(place: Location, on: string, network: Network): Brand {
  const mine = changesFor(place, network);
  const now = new Map(
    mine
      .flatMap((c) => c.adjust)
      .filter((a) => !a.until || on <= a.until)
      .map((a) => [a.rule, a]),
  );
  const office = network.brand.rules.flatMap((r) => {
    const change = now.get(r.id);
    const rule = change ? applySettings(r, change.set) : r;
    return rule ? [rule] : [];
  });
  const rules = [...office, ...mine.flatMap((c) => c.add), ...nameRules(network, place)];
  return { ...network.brand, rules };
}
