export type Lang = "de" | "en";
export type Severity = "error" | "warning" | "info";

interface RuleBase {
  id: string;
  severity: Severity;
  lang: Lang[];
  why: string;
  why_de?: string | null;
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

export interface Brand {
  id: string;
  name: string;
  version: string;
  about: string;
  rules: (DeterministicRule | JudgementRule)[];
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
