import { useMemo, useRef, useState } from "react";
import { brands, examples, type Example, type Suggestion } from "./data";
import { detectLanguage, matchRules } from "./engine/matcher";
import { applyEdit, convertFinding, toUtf16 } from "./engine/offsets";
import type { Brand, Edit, Finding, Lang } from "./engine/types";

/** Saved model output for an example, with offsets in UTF-16 units. */
export interface Saved {
  findings: Finding[];
  suggestions: Suggestion[];
}

const NOTHING_SAVED: Saved = { findings: [], suggestions: [] };

interface Note {
  key: string;
  finding: Finding;
  edit: Edit | null;
  source: "code" | "model";
  fromModel: boolean;
  withheld: string[];
}

function savedFor(example: Example): Saved {
  const at = (n: number) => toUtf16(example.text, n);
  return {
    findings: example.findings.map((f) => convertFinding(example.text, f, toUtf16)),
    suggestions: example.suggestions.map((s) => ({
      ...s,
      edit: { ...s.edit, start: at(s.edit.start), end: at(s.edit.end) },
    })),
  };
}

/** After an accepted edit, drop what it touched and keep the rest pointing at its words. */
export function shiftSaved(saved: Saved, edit: Edit): Saved {
  const delta = edit.replacement.length - (edit.end - edit.start);
  const untouched = (x: Edit | Finding) => x.end <= edit.start || x.start >= edit.end;
  const move = <T extends { start: number; end: number }>(x: T): T =>
    x.start >= edit.end ? { ...x, start: x.start + delta, end: x.end + delta } : x;
  return {
    findings: saved.findings.filter(untouched).map(move),
    suggestions: saved.suggestions
      .filter((s) => untouched(s.edit))
      .map((s) => ({ ...s, edit: move(s.edit) })),
  };
}

function toNotes(code: Finding[], saved: Saved): Note[] {
  const open = [...saved.suggestions];
  return [
    ...code.map((finding) => ({ finding, source: "code" as const })),
    ...saved.findings.map((finding) => ({ finding, source: "model" as const })),
  ]
    .sort((a, b) => a.finding.start - b.finding.start || a.finding.end - b.finding.end)
    .map(({ finding: f, source }) => {
      // One suggestion can repair several findings. It is shown with the first of them.
      const i = f.fix
        ? -1
        : open.findIndex(
            (s) => s.rule_ids.includes(f.rule_id) && s.edit.start < f.end && f.start < s.edit.end,
          );
      const s = i >= 0 ? open.splice(i, 1)[0] : undefined;
      return {
        key: `${f.rule_id}|${f.quote}|${f.start}`,
        finding: f,
        source,
        edit: f.fix ?? (s?.status === "offered" ? s.edit : null),
        fromModel: s !== undefined,
        withheld: s?.status === "withheld" ? s.problems : [],
      };
    });
}

function segments(text: string, notes: Note[], active: string | null) {
  const cuts = new Set([0, text.length]);
  for (const { finding: f } of notes) cuts.add(f.start).add(f.end);
  const ordered = [...cuts].sort((a, b) => a - b);
  return ordered.slice(0, -1).map((start, i) => {
    const end = ordered[i + 1]!;
    const here = notes.filter((n) => n.finding.start <= start && n.finding.end >= end);
    const source = here.some((n) => n.source === "code") ? "code" : here.length ? "model" : "";
    const on = here.some((n) => n.key === active) ? " on" : "";
    const both = here.some((n) => n.source === "model") && source === "code" ? " both" : "";
    return { start, body: text.slice(start, end), mark: source && `mark ${source}${both}${on}` };
  });
}

const firstOf = (brandId: string) => examples.find((e) => e.brand === brandId)!;

export function Desk({ brand, onBrand }: { brand: Brand; onBrand: (id: string) => void }) {
  const [example, setExample] = useState<Example | null>(() => firstOf(brand.id));
  const [text, setText] = useState(() => firstOf(brand.id).text);
  const [saved, setSaved] = useState<Saved>(() => savedFor(firstOf(brand.id)));
  const [typed, setTyped] = useState(false);
  const [langChoice, setLangChoice] = useState<Lang | "auto">("auto");
  const [rejected, setRejected] = useState<ReadonlySet<string>>(new Set());
  const [active, setActive] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  const lang = langChoice === "auto" ? detectLanguage(text) : langChoice;

  const notes = useMemo(
    () => toNotes(matchRules(text, brand, lang), saved).filter((n) => !rejected.has(n.key)),
    [text, brand, lang, saved, rejected],
  );

  function open(next: Example) {
    setExample(next);
    setText(next.text);
    setSaved(savedFor(next));
    setTyped(false);
    setRejected(new Set());
    setActive(null);
    setLangChoice("auto");
  }

  function write(value: string) {
    setText(value);
    setTyped(true);
    setSaved(NOTHING_SAVED);
    setActive(null);
  }

  function clear() {
    write("");
    setExample(null);
    setRejected(new Set());
    area.current?.focus();
  }

  function accept(edit: Edit) {
    setText((t) => applyEdit(t, edit));
    setSaved((s) => shiftSaved(s, edit));
    setActive(null);
    area.current?.focus();
  }

  function select(note: Note) {
    setActive(note.key);
    area.current?.focus();
    area.current?.setSelectionRange(note.finding.start, note.finding.end);
  }

  function followCaret() {
    const at = area.current?.selectionStart ?? -1;
    const hit = notes.find((n) => n.finding.start <= at && at <= n.finding.end);
    setActive(hit?.key ?? null);
  }

  const examplesHere = examples.filter((e) => e.brand === brand.id);

  return (
    <section className="desk" aria-label="Check a text">
      <div className="controls">
        <fieldset className="brands">
          <legend>Brand</legend>
          {brands.map((b) => (
            <label key={b.id}>
              <input
                type="radio"
                name="brand"
                checked={b.id === brand.id}
                onChange={() => {
                  onBrand(b.id);
                  open(firstOf(b.id));
                }}
              />
              <span>{b.name}</span>
            </label>
          ))}
        </fieldset>
        <label className="field">
          Example text
          <select
            value={example && !typed ? example.id : ""}
            onChange={(e) => {
              const next = examples.find((x) => x.id === e.target.value);
              if (next) open(next);
            }}
          >
            <option value="">Your own text</option>
            {examplesHere.map((e) => (
              <option key={e.id} value={e.id}>
                {e.lang.toUpperCase()}, {e.kind}: {e.text.slice(0, 34)}…
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Language
          <select
            value={langChoice}
            onChange={(e) => setLangChoice(e.target.value as Lang | "auto")}
          >
            <option value="auto">Detect ({lang === "de" ? "German" : "English"})</option>
            <option value="de">German</option>
            <option value="en">English</option>
          </select>
        </label>
        <button type="button" className="plain" onClick={clear}>
          Clear
        </button>
      </div>

      <div className="sheet-and-margin">
        <div className="sheet">
          <div className="layers" lang={lang}>
            <div className="backdrop" aria-hidden="true">
              {segments(text, notes, active).map((s) =>
                s.mark ? (
                  <span key={s.start} className={s.mark}>
                    {s.body}
                  </span>
                ) : (
                  s.body
                ),
              )}
              {"\n"}
            </div>
            <textarea
              ref={area}
              value={text}
              onChange={(e) => write(e.target.value)}
              onSelect={followCaret}
              aria-label="Text to check"
              placeholder="Type or paste your own text here."
              spellCheck={false}
            />
          </div>
        </div>

        <div className="margin">
          <p className="status" aria-live="polite">
            <strong>
              {notes.length === 0
                ? "Nothing found"
                : `${notes.length} finding${notes.length > 1 ? "s" : ""}`}
            </strong>
          </p>
          <ul className="legend">
            <li className="code">Matched by code, live in your browser</li>
            <li className={typed || !example ? "model off" : "model"}>
              {typed || !example
                ? "Tone and framing: not checked. That needs a model, and this page has none."
                : `Tone and framing: saved answer from ${example.model}, ${example.recorded_on}`}
            </li>
          </ul>
          <ol className="notes">
            {notes.map((n) => (
              <li key={n.key} className={`note ${n.source}${n.key === active ? " on" : ""}`}>
                <button type="button" className="where" onClick={() => select(n)}>
                  <q>{n.finding.quote}</q>
                </button>
                <p>{n.finding.message}</p>
                <p className="meta">
                  <span>{n.finding.severity}</span> <code>{n.finding.rule_id}</code>
                  {n.source === "model" && <span> confidence {n.finding.confidence}</span>}
                </p>
                {n.edit && (
                  <p className="proposal">
                    {n.edit.replacement ? (
                      <>
                        {n.edit.start === n.edit.end ? "Add" : "Change to"}{" "}
                        <ins>{n.edit.replacement.replace(/^\. /, "").trim()}</ins>
                      </>
                    ) : (
                      "Delete this passage."
                    )}
                    {n.fromModel && <span className="origin"> Saved model answer.</span>}
                  </p>
                )}
                {n.withheld.length > 0 && (
                  <p className="proposal">
                    No safe edit. The draft was withheld: {n.withheld.join(", ").replace(/\.$/, "")}
                    .
                  </p>
                )}
                <div className="actions">
                  {n.edit && (
                    <button type="button" className="accept" onClick={() => accept(n.edit!)}>
                      Accept
                    </button>
                  )}
                  <button
                    type="button"
                    className="plain"
                    onClick={() => setRejected((r) => new Set(r).add(n.key))}
                  >
                    {n.edit ? "Reject" : "Dismiss"}
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
