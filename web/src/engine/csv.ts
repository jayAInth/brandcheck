/** Reads a content file in the browser. Same columns and messages as content.py. */
import { detectLanguage } from "./matcher";
import type { Item } from "./network";

export interface RowProblem {
  row: number;
  problem: string;
}

const REQUIRED = ["location", "channel", "date", "text"];
const MAX_ROWS = 5_000;
const MAX_TEXT = 20_000;

/** Quoted fields may contain the delimiter, line breaks and doubled quotes. */
export function parseCsv(raw: string): string[][] {
  const text = raw.replace(/^\uFEFF/, "");
  const header = text.split("\n", 1)[0]!;
  const delimiter = header.split(";").length > header.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') field += text[i++];
      else quoted = false;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delimiter) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      if (row.some(Boolean)) rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  row.push(field);
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function toDay(value: string): string | null {
  const german = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value);
  const day = german
    ? `${german[3]}-${german[2]!.padStart(2, "0")}-${german[1]!.padStart(2, "0")}`
    : value.slice(0, 10);
  const date = new Date(`${day}T00:00:00Z`);
  // "2026-02-31" would silently become March.
  const real = !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
  return real ? day : null;
}

export function readContent(
  raw: string,
  channels: string[],
): { items: Item[]; problems: RowProblem[] } {
  const [header = [], ...rows] = parseCsv(raw);
  const names = header.map((h) => h.trim());
  const missing = REQUIRED.filter((c) => !names.includes(c));
  if (missing.length) throw new Error(`These columns are missing: ${missing.join(", ")}.`);
  if (rows.length > MAX_ROWS) {
    throw new Error(`The file has ${rows.length} rows. This page reads up to ${MAX_ROWS}.`);
  }
  const items: Item[] = [];
  const problems: RowProblem[] = [];
  const seen = new Set<string>();
  rows.forEach((cells, i) => {
    const row = i + 2;
    const get = (name: string) => (cells[names.indexOf(name)] ?? "").trim();
    const refuse = (problem: string) => problems.push({ row, problem });
    const empty = REQUIRED.filter((c) => !get(c));
    if (empty.length) return refuse(`empty: ${empty.join(", ")}`);
    if (!channels.includes(get("channel"))) return refuse(`unknown channel ${get("channel")}`);
    if (get("text").length > MAX_TEXT) return refuse(`longer than ${MAX_TEXT} characters`);
    const date = toDay(get("date"));
    if (!date) return refuse(`not a date: ${get("date")}`);
    const lang = get("lang").toLowerCase();
    if (lang && lang !== "de" && lang !== "en") return refuse(`unsupported language ${lang}`);
    const id = get("id") || `row-${row}`;
    if (seen.has(id)) return refuse(`the id ${id} was already used`);
    seen.add(id);
    items.push({
      id,
      location: get("location"),
      channel: get("channel"),
      date,
      url: get("url"),
      lang: lang === "de" || lang === "en" ? lang : detectLanguage(get("text")),
      text: get("text"),
    });
  });
  return { items, problems };
}
