import type { Edit, Finding } from "./types";

/** Python counts code points, the DOM counts UTF-16 units. They differ after an emoji. */
export function toUtf16(text: string, codePoints: number): number {
  return [...text].slice(0, codePoints).join("").length;
}

export function toCodePoints(text: string, utf16: number): number {
  return [...text.slice(0, utf16)].length;
}

function convertEdit(text: string, edit: Edit, convert: typeof toUtf16): Edit {
  return { ...edit, start: convert(text, edit.start), end: convert(text, edit.end) };
}

export function convertFinding(text: string, f: Finding, convert: typeof toUtf16): Finding {
  return {
    ...f,
    start: convert(text, f.start),
    end: convert(text, f.end),
    fix: f.fix && convertEdit(text, f.fix, convert),
  };
}

export function applyEdit(text: string, edit: Edit): string {
  return text.slice(0, edit.start) + edit.replacement + text.slice(edit.end);
}
