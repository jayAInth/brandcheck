/** The draft of a message to a location. Nothing is sent. Same words as message.py. */
import data from "../data/message.json";
import { changesFor } from "./local";
import type { LocationView, Period } from "./network";
import type { Lang, Location, Network } from "./types";

const { texts, words } = data as { texts: typeof data.texts; words: Record<string, string> };
/** A channel that somebody named on their own keeps its name. */
export const channelIn = (channel: string, lang: Lang) =>
  (data.channels[lang] as Record<string, string>)[channel] ?? channel;
const GERMAN = data.german as [string, string][];

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (_, name: string) => values[name] ?? "");

/** The sentences of the code rules in German. A model answers in the language of the text. */
export function inGerman(message: string): string {
  const amount = /^(.+ is not on the current offer list\.) (.+)$/.exec(message);
  if (amount) return `${inGerman(amount[1]!)} ${inGerman(amount[2]!)}`;
  for (const [pattern, german] of GERMAN) {
    const found = new RegExp(pattern, "s").exec(message);
    if (!found) continue;
    let values = found.slice(1);
    if (pattern.startsWith("^Missing")) {
      values = [
        values[0]!
          .split(", ")
          .map((w) => words[w] ?? w)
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
    ...changesFor(place, network).flatMap((c) => c.add),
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
  const t = texts[lang] as Record<string, string>;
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
    const where = { quote: c.quote, day: day(item.date), channel: channelIn(item.channel, lang) };
    lines.push(`${i + 1}. ${fill((c.quote ? t.words : t.whole)!, where)}`);
    if (item.url) lines.push(`   ${item.url}`);
    const message = lang === "de" ? inGerman(c.message) : c.message;
    lines.push(`   ${fill(t.rule!, { message })}`);
    lines.push(`   ${fill(t.why!, { why: reasonFor(c.rule_id, view.place, network, lang) })}`);
    if (c.status.answerBy) lines.push(`   ${fill(t.answer!, { day: day(c.status.answerBy) })}`);
    lines.push("");
  });
  return [...lines, t.fair, "", t.bye].join("\n") + "\n";
}
