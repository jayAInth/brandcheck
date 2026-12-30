/** Saved examples and test-set results, made by scripts/export_web.py. */
import { convertFinding, toUtf16 } from "@/engine/offsets";
import type { Brand, Finding, Lang } from "@/engine/types";
import brandsJson from "./brands.json";
import examplesJson from "./examples.json";

export interface Example {
  id: string;
  brand: string;
  lang: Lang;
  kind: string;
  text: string;
  model: string;
  recorded_on: string;
  findings: Finding[];
}

export const brands = brandsJson as unknown as Brand[];
/** Python counts code points. The browser counts UTF-16 units. */
export const examples = (examplesJson as unknown as Example[]).map((e) => ({
  ...e,
  findings: e.findings.map((f) => convertFinding(e.text, f, toUtf16)),
}));
export const example = (id: string | null) => examples.find((e) => e.id === id);
export const brandOf = (e: Example) => brands.find((b) => b.id === e.brand)!;
