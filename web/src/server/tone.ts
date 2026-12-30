/** Reads a few short texts for tone. The browser sends rules and texts, never the instructions. */
import "server-only";
import { z } from "zod";
import data from "@/data/prompts.json";
import type { Severity } from "@/engine/types";
import { askJson } from "@/lib/live/llm";
import type { Step } from "@/lib/live/route";
import { MAX_BATCH_CHARS, MAX_BATCH_TEXTS, MAX_TONE_RULES } from "@/setup/results";
import { fence, keepsFacts, locate } from "./quotes";

const id = z.string().regex(/^[a-z0-9-]{1,80}$/);
export const toneInput = z.strictObject({
  lang: z.enum(["de", "en"]),
  rules: z
    .array(
      z.strictObject({
        id,
        severity: z.enum(["error", "warning", "info"]),
        rule: z.string().min(1).max(1_000),
        breaks: z.array(z.string().max(500)).max(10),
        fine: z.array(z.string().max(500)).max(10),
      }),
    )
    .min(1, "Add a tone rule first.")
    .max(MAX_TONE_RULES, `At most ${MAX_TONE_RULES} tone rules fit into one check.`),
  texts: z
    .array(z.strictObject({ id, text: z.string().trim().min(1, "Paste a text first.") }))
    .min(1)
    .max(MAX_BATCH_TEXTS)
    .refine(
      (all) => all.reduce((n, t) => n + t.text.length, 0) <= MAX_BATCH_CHARS,
      `At most ${MAX_BATCH_CHARS} characters fit into one check.`,
    )
    .refine((all) => new Set(all.map((t) => t.id)).size === all.length, "A text is in here twice."),
});
export type ToneInput = z.infer<typeof toneInput>;

export interface ToneAnswer {
  /** Answers whose words are not in the text. They are not shown, only counted. */
  dropped: number;
  findings: {
    text: string;
    rule_id: string;
    severity: Severity;
    confidence: "high" | "medium" | "low";
    start: number;
    end: number;
    quote: string;
    message: string;
    rewrite: string | null;
  }[];
}

const answer = z.object({
  findings: z
    .array(
      z.object({
        text_id: z.string(),
        rule_id: z.string(),
        quote: z.string(),
        explanation: z.string(),
        confidence: z.enum(["high", "medium", "low"]),
        rewrite: z.string(),
      }),
    )
    .max(200),
});

/** The command line asks for the same things. The website also asks for a new wording. */
const jsonSchema = structuredClone(data.schemas.find_batch) as unknown as {
  $defs: { RawBatchFinding: { properties: Record<string, unknown>; required: string[] } };
};
jsonSchema.$defs.RawBatchFinding.properties.rewrite = { type: "string" };
jsonSchema.$defs.RawBatchFinding.required.push("rewrite");

export function toneRequest({ rules, texts }: ToneInput): { system: string; user: string } {
  const { find, find_mixed, rewrite } = data.text;
  const listed = rules.map((r) => ({
    id: r.id,
    rule: r.rule,
    breaks_it: r.breaks,
    does_not_break_it: r.fine,
  }));
  const body = texts.map((t) => `text_id: ${t.id}\n${fence(t.text)}`).join("\n\n");
  return {
    system: find + find_mixed + rewrite,
    user: `Rules:\n${JSON.stringify(listed, null, 1)}\n\nTexts:\n${body}`,
  };
}

export async function readTone(
  input: ToneInput,
  { step, signal }: { step: Step; signal: AbortSignal },
): Promise<ToneAnswer> {
  step("read", "Reading the texts");
  const { data: raw } = await askJson({
    ...toneRequest(input),
    schema: answer,
    jsonSchema: jsonSchema as unknown as Record<string, unknown>,
    maxTokens: 4_000,
    timeoutMs: 50_000,
    signal,
  });
  step("read", "Reading the texts", "done");
  step("verify", "Looking for each quote in the text");
  const result = verifyTone(input, raw.findings);
  step("verify", "Looking for each quote in the text", "done");
  return result;
}

export function verifyTone(
  { rules, texts }: ToneInput,
  raw: z.infer<typeof answer>["findings"],
): ToneAnswer {
  const taken = new Map<string, [number, number][]>();
  const findings: ToneAnswer["findings"] = [];
  let dropped = 0;
  for (const f of raw) {
    const text = texts.find((t) => t.id === f.text_id);
    const rule = rules.find((r) => r.id === f.rule_id);
    const key = `${f.text_id}|${f.rule_id}`;
    const used = taken.get(key) ?? [];
    const span = text && rule ? locate(f.quote, text.text, used) : null;
    if (!text || !rule || !span) {
      dropped++;
      continue;
    }
    taken.set(key, [...used, span]);
    const quote = text.text.slice(...span);
    const rewrite = f.rewrite.trim();
    const usable = rewrite && rewrite !== quote && rewrite.length <= 2 * quote.length + 200;
    findings.push({
      text: f.text_id,
      rule_id: rule.id,
      severity: rule.severity,
      confidence: f.confidence,
      start: span[0],
      end: span[1],
      quote,
      message: f.explanation.trim().slice(0, 400),
      rewrite: usable && keepsFacts(quote, rewrite) ? rewrite : null,
    });
  }
  return { findings, dropped };
}
