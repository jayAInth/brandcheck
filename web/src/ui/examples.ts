import type { Example } from "@/data";
import type { T } from "@/setup/words";

export const SHOWN = ["w05", "w26", "w08"];
const TITLES: Record<string, [string, string]> = {
  w12: ["Product page, German: talking down others", "Produktseite: andere schlechtmachen"],
  p24: ["Advert, English: pressure to act now", "Anzeige, Englisch: Druck, sofort zu handeln"],
  p10: ["Blog, German: tax advice from a bank", "Blog: Steuertipps von einer Bank"],
  w05: ["Product page, German", "Produktseite"],
  w26: [
    "Product page, English: a promise nobody can keep",
    "Produktseite, Englisch: ein Versprechen, das niemand halten kann",
  ],
  w08: ["Post, German: mocking car drivers", "Beitrag: Spott über Autofahrer"],
};
export const exampleTitle = (e: Example, t: T) =>
  TITLES[e.id] ? t(...TITLES[e.id]!) : `${e.kind}, ${e.lang}`;
