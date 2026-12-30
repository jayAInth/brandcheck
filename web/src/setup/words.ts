/** How rules read in words, in both languages of the interface. */
import { channelIn } from "../engine/message";
import type { Lang, Network, NetworkRule, Rule, Severity } from "../engine/types";

export type T = (en: string, de: string) => string;
export const say =
  (lang: Lang): T =>
  (en, de) =>
    lang === "de" ? de : en;

export type Kind = Rule["type"] | NetworkRule["type"];
export type AnyRule = Rule | NetworkRule;
type Pair = [string, string];

/** In the order of the list to choose from: name and what it is for. */
export const KINDS: Record<Kind, { name: Pair; hint: Pair; why: Pair }> = {
  banned_terms: {
    name: ["Words to avoid", "Wörter vermeiden"],
    hint: ["and what to write instead", "und was man stattdessen schreibt"],
    why: ["We do not use these words.", "Diese Wörter verwenden wir nicht."],
  },
  naming: {
    name: ["Spelling of names", "Schreibweise von Namen"],
    hint: ["brand and product names", "Marken- und Produktnamen"],
    why: ["Our names are always written the same way.", "Unsere Namen schreiben wir immer gleich."],
  },
  required_text: {
    name: ["Required note", "Pflichthinweis"],
    hint: ["a text that says X also says Y", "wer X schreibt, schreibt auch Y"],
    why: ["This note belongs to the statement.", "Dieser Hinweis gehört zu der Aussage."],
  },
  address: {
    name: ["Form of address", "Anrede"],
    hint: ["du or Sie in German texts", "du oder Sie"],
    why: [
      "We speak to customers the same way everywhere.",
      "Wir sprechen Kunden überall gleich an.",
    ],
  },
  sentence_length: {
    name: ["Sentence length", "Satzlänge"],
    hint: ["most words in one sentence", "höchste Wortzahl pro Satz"],
    why: ["Short sentences are easier to read.", "Kurze Sätze liest man leichter."],
  },
  character_limit: {
    name: ["Exclamation marks", "Ausrufezeichen"],
    hint: ["how many per text", "wie viele pro Text"],
    why: ["Many exclamation marks look like shouting.", "Viele Ausrufezeichen wirken laut."],
  },
  offers: {
    name: ["Offers and prices", "Angebote und Preise"],
    hint: ["your list with prices and dates", "Ihre Liste mit Preisen und Laufzeiten"],
    why: [
      "Customers rely on the prices they read.",
      "Kunden verlassen sich auf Preise, die sie lesen.",
    ],
  },
  contact: {
    name: ["Contact details", "Kontaktdaten"],
    hint: ["phone, email and address of each location", "Telefon, E-Mail und Adresse je Standort"],
    why: [
      "A wrong number sends customers to somebody else.",
      "Eine falsche Nummer schickt Kunden zu anderen.",
    ],
  },
  location_name: {
    name: ["Names of locations", "Namen der Standorte"],
    hint: ["as written in your list", "wie in Ihrer Liste geschrieben"],
    why: [
      "One spelling makes you easier to find.",
      "Eine Schreibweise macht den Standort auffindbar.",
    ],
  },
  required_details: {
    name: ["Details that must appear", "Pflichtangaben"],
    hint: ["for example in the imprint", "zum Beispiel im Impressum"],
    why: ["Readers must see who is behind the text.", "Man muss sehen, wer hinter dem Text steht."],
  },
  judgement: {
    name: ["Tone", "Ton"],
    hint: ["in one sentence, read by an AI service", "in einem Satz, gelesen von einem KI-Dienst"],
    why: ["This is how we want to sound.", "So wollen wir klingen."],
  },
};

export const DETAIL_NAMES: Record<string, Pair> = {
  legal_name: ["company name", "Firmenname"],
  street: ["street", "Straße"],
  postcode: ["postcode", "Postleitzahl"],
  phone: ["phone", "Telefon"],
  email: ["email", "E-Mail"],
};

export const channelName = (c: string, t: T) => t(channelIn(c, "en"), channelIn(c, "de"));

export const SEVERITY: Record<Severity, Pair> = {
  error: ["Must be fixed", "Muss geändert werden"],
  warning: ["Should be fixed", "Sollte geändert werden"],
  info: ["Worth a look", "Hinweis"],
};

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function some(values: string[], t: T, most = 6): string {
  const more = values.length - most;
  const shown = values.slice(0, most).join(", ");
  return more > 0 ? shown + t(` and ${more} more`, ` und ${more} weitere`) : shown;
}

/** One rule in one line. */
export function describe(r: AnyRule, n: Network, t: T): string {
  switch (r.type) {
    case "banned_terms": {
      const terms = r.terms.map((x) => (x.use ? `${x.term} → ${x.use}` : x.term));
      return t("Do not write: ", "Nicht schreiben: ") + some(terms, t);
    }
    case "naming":
      return t("Write exactly: ", "Genau so schreiben: ") + some(r.names, t);
    case "required_text": {
      const when = some(r.when, t, 3);
      return t(
        `A text that says “${when}” also says: “${r.any_of[0]}”`,
        `Wo „${when}“ steht, steht auch: „${r.any_of[0]}“`,
      );
    }
    case "address":
      return t(`German texts say “${r.form}”`, `Leser werden mit „${r.form}“ angesprochen`);
    case "sentence_length":
      return t(
        `At most ${r.max_words} words in a sentence`,
        `Höchstens ${r.max_words} Wörter pro Satz`,
      );
    case "character_limit":
      return t(`At most ${r.max} “${r.char}” in a text`, `Höchstens ${r.max} „${r.char}“ pro Text`);
    case "judgement":
      return r.rule;
    case "contact":
      return t(
        "Phone, email and address match your list of locations",
        "Telefon, E-Mail und Adresse stimmen mit Ihrer Standortliste überein",
      );
    case "location_name":
      return t(
        "The name of the location is written as in your list",
        "Der Name des Standorts ist wie in Ihrer Liste geschrieben",
      );
    case "required_details": {
      const where = r.channels?.map((c) => channelName(c, t)).join(", ");
      const what = r.details.map((d) => t(...DETAIL_NAMES[d]!)).join(", ");
      return `${where ?? t("Every text", "Jeder Text")}: ${what}`;
    }
    case "offers": {
      const k = n.offers.length;
      return t(
        `Prices, discounts and dates match your list of ${plural(k, "offer", "offers")}`,
        `Preise, Rabatte und Laufzeiten stimmen mit Ihrer Liste überein (${plural(k, "Angebot", "Angebote")})`,
      );
    }
  }
}
