/** Is the quote really in the text? Same rule as `locate` in judge.py. */
const SPACE = " \\t\\n\\r\\u00a0\\u202f";

/** Only line breaks and quote marks may differ. */
export function locate(
  quote: string,
  text: string,
  taken: [number, number][] = [],
): [number, number] | null {
  const words = quote.match(new RegExp(`[^${SPACE}]+`, "gu"));
  if (!words) return null;
  const pattern = words
    .map((w) =>
      w
        .replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&")
        .replace(/["“”„«»]/g, '["“”„«»]')
        .replace(/['’]/g, "['’]"),
    )
    .join(`[${SPACE}]+`);
  for (const m of text.matchAll(new RegExp(pattern, "gu"))) {
    const span: [number, number] = [m.index, m.index + m[0].length];
    if (!taken.some(([s, e]) => s === span[0] && e === span[1])) return span;
  }
  return null;
}

const NUMBER = /\d+(?:[.,:]\d+)*(?:[ \u00a0]?%)?/g;
const LINK = /https?:\/\/\S+|www\.\S+|\S+@\S+/giu;
const sorted = (text: string, pattern: RegExp) =>
  (text.match(pattern) ?? [])
    .map((v) => v.replace(/[ \u00a0]/g, ""))
    .sort()
    .join("|");

/** A new wording must keep every number, link and address. Code can compare those. */
export const keepsFacts = (before: string, after: string) =>
  sorted(before, NUMBER) === sorted(after, NUMBER) && sorted(before, LINK) === sorted(after, LINK);

/** Untrusted text goes between markers that it cannot know, so it cannot close them early. */
export function fence(text: string): string {
  const mark = `text-${crypto.randomUUID().slice(0, 13)}`;
  return `<${mark}>\n${text}\n</${mark}>`;
}
