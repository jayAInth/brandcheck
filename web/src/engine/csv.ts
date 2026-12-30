/** Reads tables from a CSV file or pasted from a spreadsheet. */

/** Quoted fields may contain the delimiter, line breaks and doubled quotes. */
export function parseTable(raw: string): string[][] {
  const text = raw.replace(/^\uFEFF/, "");
  const header = text.split("\n", 1)[0]!;
  // Spreadsheets paste tabs. Excel writes semicolons where the comma is the decimal sign.
  const delimiter = ["\t", ";", ","].reduce((best, d) =>
    header.split(d).length > header.split(best).length ? d : best,
  );
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const endRow = () => {
    row.push(field);
    if (row.some((c) => c.trim())) rows.push(row);
    row = [];
    field = "";
  };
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
      endRow();
    } else field += c;
  }
  endRow();
  return rows;
}

/** Excel on Windows still writes files that are not UTF-8. German umlauts would be lost. */
export function decode(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

const cell = (value: string) => {
  // A cell that starts like a formula would be run by a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",;\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** German Excel expects semicolons. The mark at the start tells Excel that it is UTF-8. */
export const toCsv = (rows: string[][], separator: "," | ";") =>
  "\uFEFF" + rows.map((r) => r.map(cell).join(separator)).join("\r\n") + "\r\n";

export function toDay(value: string): string | null {
  const german = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value);
  const day = german
    ? `${german[3]}-${german[2]!.padStart(2, "0")}-${german[1]!.padStart(2, "0")}`
    : value.slice(0, 10);
  const date = new Date(`${day}T00:00:00Z`);
  // "2026-02-31" would silently become March.
  const real = !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
  return real ? day : null;
}
