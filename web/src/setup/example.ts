/** The made-up franchise. Loaded only when somebody opens it. */
import data from "@/data/example.json";
import { brandFor } from "@/engine/local";
import type { Item, Network } from "@/engine/types";
import { signature, toneRulesOf } from "./results";
import type { ToneFinding, Work } from "./work";

export function exampleWork(): Work {
  const { texts, ...network } = data.setup as unknown as Network & { texts: Item[] };
  const places = new Map(network.locations.map((p) => [p.id, p]));
  const byId = new Map(texts.map((t) => [t.id, t]));
  const { recorded_on: on } = data.tone;
  const tone = Object.fromEntries(
    data.tone.items.map((r) => {
      const t = byId.get(r.item)!;
      const { rules } = brandFor(places.get(t.location)!, t.date, network);
      const findings = (r.findings as unknown as ToneFinding[]).map((f) => ({ ...f, fix: null }));
      return [r.item, { on, rules: signature(toneRulesOf(rules, t.lang)), findings }];
    }),
  );
  return { network, texts, decisions: {}, tone };
}
