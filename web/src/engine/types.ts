/** The shapes of the rule file and the network file. Same fields as rules.py and network.py. */
export type Lang = "de" | "en";
export type Severity = "error" | "warning" | "info";

export interface Approval {
  status: "draft" | "approved";
  by?: string | null;
  on?: string | null;
  source_quote?: string | null;
}

interface RuleBase {
  id: string;
  severity: Severity;
  lang: Lang[];
  why: string;
  why_de?: string | null;
  adjustable: boolean;
  /** Rules written by hand carry no approval. Drafts are not applied until a person accepts them. */
  approval?: Approval | null;
}

export type DeterministicRule = RuleBase &
  (
    | { type: "banned_terms"; terms: { term: string; use?: string | null }[]; allow_in: string[] }
    | { type: "required_text"; when: string[]; any_of: string[] }
    | { type: "naming"; names: string[] }
    | { type: "sentence_length"; max_words: number }
    | { type: "address"; form: "du" | "Sie" }
    | { type: "character_limit"; char: string; max: number }
  );

export type JudgementRule = RuleBase & {
  type: "judgement";
  rule: string;
  breaks: string[];
  fine: string[];
};

export type Rule = DeterministicRule | JudgementRule;

export interface Brand {
  schema_version: 1;
  id: string;
  name: string;
  version: string;
  about: string;
  protected_names: string[];
  rules: Rule[];
}

export interface Edit {
  start: number;
  end: number;
  replacement: string;
}

export interface Finding {
  rule_id: string;
  rule_type: string;
  severity: Severity;
  confidence: "exact" | "high" | "medium" | "low";
  start: number;
  end: number;
  quote: string;
  message: string;
  fix: Edit | null;
}

export interface Location {
  id: string;
  name: string;
  region: string;
  lang: Lang;
  channels: string[];
  legal_name: string;
  street: string;
  postcode: string;
  city: string;
  phones: string[];
  emails: string[];
  former_names: string[];
  pages: { url: string; channel: string }[];
}

export interface Offer {
  id: string;
  name: string;
  terms: string[];
  prices: number[];
  discounts: number[];
  valid_from: string;
  valid_to: string | null;
  only_for: { regions: string[]; locations: string[] } | null;
}

export const DETAILS = ["legal_name", "street", "postcode", "phone", "email"] as const;
export type Detail = (typeof DETAILS)[number];

export type NetworkRule = {
  id: string;
  severity: Severity;
  why: string;
  why_de: string | null;
  channels: string[] | null;
} & (
  | { type: "offers"; price_words: string[]; discount_words: string[] }
  | { type: "contact" }
  | { type: "location_name" }
  | { type: "required_details"; details: Detail[] }
);

export interface RuleSettings {
  max_words: number | null;
  max: number | null;
  any_of: string[] | null;
  allow_in: string[] | null;
  severity: Severity | null;
  off: boolean;
}

export interface Adjustment {
  rule: string;
  set: RuleSettings;
  reason: string;
  approved_by: string;
  until: string | null;
}

export interface Change {
  for: { region: string | null; location: string | null };
  add: Rule[];
  adjust: Adjustment[];
}

export interface StatusRule {
  min_items: number;
  min_words: number;
  frequent_above: number;
}

export interface Network {
  schema_version: 1;
  id: string;
  name: string;
  brand: Brand;
  settings: { answer_within_days: Record<Severity, number>; status: StatusRule };
  channels: string[];
  shared_contacts: { phones: string[]; emails: string[] };
  rules: NetworkRule[];
  offers: Offer[];
  changes: Change[];
  locations: Location[];
}

export interface Item {
  id: string;
  location: string;
  channel: string;
  date: string;
  url: string;
  lang: Lang;
  text: string;
  /** The day the text was added here. The time to answer counts from it. */
  added: string;
}
