/** Drafts rules from a brand guide. Nothing here applies until a person accepts it. */
import "server-only";
import { z } from "zod";
import data from "@/data/prompts.json";
import { detectLanguage } from "@/engine/matcher";
import type { Rule } from "@/engine/types";
import { LiveError } from "@/lib/live/errors";
import { askJson } from "@/lib/live/llm";
import type { Step } from "@/lib/live/route";
import { rule as ruleSchema } from "@/setup/schema";
import { MAX_GUIDE } from "@/setup/limits";
import { apart } from "@/setup/rules";
import { freeId } from "@/setup/work";
import { fence, locate } from "./quotes";

export const draftInput = z.strictObject({
  guide: z
    .string()
    .trim()
    .min(40, "Paste at least a few sentences of your guide.")
    .max(MAX_GUIDE, `Paste at most ${MAX_GUIDE} characters: the parts about wording.`),
});

const drafted = z.object({
  rules: z.array(z.record(z.string(), z.unknown())).max(80),
});

export interface DraftAnswer {
  rules: Rule[];
  /** Why a draft was thrown away. The wording of the rule is the model's and is not repeated. */
  skipped: { no_quote: number; incomplete: number };
}

/** Models like to fill in fields of other rule types too. Those say nothing about this rule, so they are left out. */
function parseOwnFields(draft: Record<string, unknown>) {
  const first = ruleSchema.safeParse(draft);
  const extra =
    first.error?.issues.flatMap((i) =>
      i.code === "unrecognized_keys" && !i.path.length ? i.keys : [],
    ) ?? [];
  return extra.length
    ? ruleSchema.safeParse(
        Object.fromEntries(Object.entries(draft).filter(([k]) => !extra.includes(k))),
      )
    : first;
}

export function verifyDrafts(guide: string, raw: Record<string, unknown>[]): DraftAnswer {
  const rules: Rule[] = [];
  const skipped = { no_quote: 0, incomplete: 0 };
  for (const { source_quote, ...draft } of raw) {
    const span = typeof source_quote === "string" ? locate(source_quote, guide) : null;
    if (!span) {
      skipped.no_quote++;
      continue;
    }
    const fields = Object.fromEntries(Object.entries(draft).filter(([, v]) => v !== null));
    if (Array.isArray(fields.terms)) fields.terms = apart(fields.terms);
    const checked = parseOwnFields({
      ...fields,
      id: freeId(
        String(draft.id ?? ""),
        rules.map((r) => r.id),
        "rule",
      ),
      approval: { status: "draft", source_quote: guide.slice(...span) },
    });
    if (checked.success) rules.push(checked.data as Rule);
    else skipped.incomplete++;
  }
  return { rules, skipped };
}

export async function draftRules(
  { guide }: z.infer<typeof draftInput>,
  { step, signal }: { step: Step; signal: AbortSignal },
): Promise<DraftAnswer> {
  step("read", "Reading your guide");
  const { data: raw } = await askJson({
    system: data.text.draft,
    // Said again after the document and by name. The general instruction alone was not followed.
    user: `Document:\n${fence(guide)}\n\nWrite \`why\`, \`rule\`, \`breaks\` and \`fine\` in ${
      detectLanguage(guide) === "de" ? "German" : "English"
    }.`,
    schema: drafted,
    jsonSchema: data.schemas.draft as unknown as Record<string, unknown>,
    maxTokens: 8_000,
    timeoutMs: 54_000,
    signal,
  });
  step("read", "Reading your guide", "done");
  step("verify", "Looking for each sentence in your guide");
  const result = verifyDrafts(guide, raw.rules);
  step("verify", "Looking for each sentence in your guide", "done");
  if (!result.rules.length && result.skipped.no_quote + result.skipped.incomplete > 0) {
    throw new LiveError("bad_answer");
  }
  return result;
}
