import { convertFinding, toUtf16 } from "../engine/offsets";
import type { Item, Location, Network, Period } from "../engine/network";
import type { Brand, Finding, Lang } from "../engine/types";
import brandsJson from "./brands.json";
import examplesJson from "./examples.json";
import networkJson from "./network.json";
import networkResultsJson from "./network_results.json";
import resultsJson from "./results.json";

export interface Suggestion {
  edit: { start: number; end: number; replacement: string };
  before: string;
  rule_ids: string[];
  status: "offered" | "withheld";
  problems: string[];
}

export interface Example {
  id: string;
  brand: string;
  lang: Lang;
  kind: string;
  text: string;
  model: string;
  recorded_on: string;
  findings: Finding[];
  suggestions: Suggestion[];
}

export const brands = brandsJson as unknown as Brand[];
export const examples = examplesJson as unknown as Example[];
export const results = resultsJson;
export const networkResults = networkResultsJson;

export const network = networkJson as unknown as Network & {
  locations: Location[];
  model: string;
  recorded_on: string;
  changes: {
    target: string;
    adjust?: { rule: string; reason: string; approved_by: string; until?: string }[];
  }[];
};

/** The saved months, oldest first, with offsets of the saved model findings in UTF-16 units. */
export const months: Period[] = Object.values(
  networkJson.months as unknown as Record<
    string,
    { from: string; to: string; items: Item[]; model_findings: (Finding & { item: string })[] }
  >,
).map((m) => {
  const texts = new Map(m.items.map((i) => [i.id, i.text]));
  return {
    from: m.from,
    to: m.to,
    items: m.items,
    modelFindings: m.model_findings.map((f) => ({
      ...convertFinding(texts.get(f.item)!, f, toUtf16),
      item: f.item,
    })),
  };
});
