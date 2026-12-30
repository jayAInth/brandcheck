"use client";
/** Where one location may do it differently, who allowed it, and until when. */
import { MapPin, Plus, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import type { Adjustment, Rule } from "@/engine/types";
import { lines } from "@/setup/rules";
import { change, useStore } from "@/setup/store";
import { describe } from "@/setup/words";
import { setNetwork } from "@/setup/work";
import { Button, IconButton, Modal } from "./kit";
import { day, Field } from "./parts";

const NOTHING = {
  max_words: null,
  max: null,
  any_of: null,
  allow_in: null,
  severity: null,
  off: false,
};

function setting(a: Adjustment["set"], t: ReturnType<typeof useStore>["t"]): string {
  if (a.off) return t("does not apply", "gilt nicht");
  if (a.max_words !== null) return t(`up to ${a.max_words} words`, `bis zu ${a.max_words} Wörter`);
  if (a.max !== null) return t(`up to ${a.max}`, `bis zu ${a.max}`);
  const words = a.allow_in ?? a.any_of;
  return words
    ? t(`also allowed: ${words.at(-1)}`, `auch erlaubt: ${words.at(-1)}`)
    : t("changed", "geändert");
}

export function Exceptions() {
  const { t, lang, work } = useStore();
  const n = work.network;
  const adjustable = n.brand.rules.filter((r) => r.adjustable);
  const all = n.changes.flatMap((c, at) => c.adjust.map((a) => ({ c, a, at })));
  const [open, setOpen] = useState(false);
  const target = (c: (typeof n.changes)[number]) =>
    c.for.location
      ? n.locations.find((p) => p.id === c.for.location)?.name
      : `${t("Region", "Region")} ${c.for.region}`;
  const remove = (at: number, id: string) =>
    change(
      (w) =>
        setNetwork(w, {
          changes: w.network.changes
            .map((x, i) => (i === at ? { ...x, adjust: x.adjust.filter((y) => y.rule !== id) } : x))
            .filter((x) => x.adjust.length || x.add.length),
        }),
      t("The exception was removed.", "Die Ausnahme wurde entfernt."),
    );
  return (
    <section className="group" aria-label={t("Local exceptions", "Ausnahmen vor Ort")}>
      <h2 className="group-head">
        {t("Local exceptions", "Ausnahmen vor Ort")} <span>{all.length}</span>
        {adjustable.length > 0 && (
          <Button look="plain" icon={Plus} onClick={() => setOpen(true)}>
            {t("Add an exception", "Ausnahme hinzufügen")}
          </Button>
        )}
      </h2>
      <p className="group-note">
        {adjustable.length
          ? t(
              "You marked some rules as open to exceptions. All others apply everywhere.",
              "Für einige Regeln haben Sie Ausnahmen zugelassen. Alle anderen gelten überall.",
            )
          : t(
              "No rule allows an exception yet. Open a rule and tick “A location may get an exception”.",
              "Noch lässt keine Regel Ausnahmen zu. Öffnen Sie eine Regel und setzen Sie den Haken „Ein Standort darf eine Ausnahme bekommen“.",
            )}
      </p>
      <ul>
        {all.map(({ c, a, at }) => {
          const rule = n.brand.rules.find((r) => r.id === a.rule);
          return (
            <li key={`${at}${a.rule}`} className="row tall">
              <MapPin aria-hidden="true" />
              <p>
                <b>{target(c)}</b> {rule && describe(rule, n, t)} ({setting(a.set, t)}
                {a.until && `, ${t("until", "bis")} ${day(a.until, lang)}`})
                <small>
                  {a.reason} {t("Approved by", "Freigegeben von")} {a.approved_by}.
                </small>
              </p>
              <IconButton
                icon={Trash2}
                label={`${t("Remove", "Entfernen")}: ${target(c)}`}
                onClick={() => remove(at, a.rule)}
              />
            </li>
          );
        })}
      </ul>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={t("Add an exception", "Ausnahme hinzufügen")}
      >
        <ExceptionForm rules={adjustable} onDone={() => setOpen(false)} />
      </Modal>
    </section>
  );
}

function ExceptionForm({ rules, onDone }: { rules: Rule[]; onDone: () => void }) {
  const { t, work, today } = useStore();
  const n = work.network;
  const [v, setV] = useState({
    place: n.locations[0]!.id,
    rule: rules[0]!.id,
    off: false,
    value: "",
    reason: "",
    by: "",
    until: "",
  });
  const [errors, setErrors] = useState<Partial<Record<keyof typeof v, string>>>({});
  const rule = rules.find((r) => r.id === v.rule)!;
  const field = (
    {
      sentence_length: "max_words",
      character_limit: "max",
      required_text: "any_of",
      banned_terms: "allow_in",
    } as const
  )[rule.type as "banned_terms"] as "max_words" | "max" | "any_of" | "allow_in" | undefined;
  const label =
    field &&
    {
      max_words: t("Most words in a sentence", "Höchstens Wörter pro Satz"),
      max: t("Most per text", "Höchstens pro Text"),
      any_of: t(
        "Another accepted note, word for word",
        "Weiterer erlaubter Hinweis, Wort für Wort",
      ),
      allow_in: t(
        "Allowed inside these words, for example a street name",
        "Erlaubt innerhalb dieser Wörter, zum Beispiel ein Straßenname",
      ),
    }[field];
  const off = v.off || !field;

  function submit(e: FormEvent) {
    e.preventDefault();
    const wrong: typeof errors = {};
    const number = Number(v.value);
    if (!off && (field === "max" || field === "max_words")) {
      const old = Number((rule as unknown as Record<string, unknown>)[field]);
      if (!/^\d{1,4}$/.test(v.value.trim()) || number <= old) {
        wrong.value = t(`Enter a number above ${old}.`, `Geben Sie eine Zahl über ${old} ein.`);
      }
    } else if (!off && !lines(v.value).length) {
      wrong.value = t("Enter the words.", "Geben Sie die Wörter ein.");
    }
    if (!v.reason.trim()) wrong.reason = t("Say why.", "Nennen Sie den Grund.");
    if (!v.by.trim()) wrong.by = t("Who approved it?", "Wer hat es freigegeben?");
    if (v.until && v.until < today) wrong.until = t("This day is over.", "Dieser Tag ist vorbei.");
    const p = n.locations.find((x) => x.id === v.place)!;
    if (
      n.changes.some(
        (c) =>
          (c.for.location === p.id || c.for.region === p.region) &&
          c.adjust.some((a) => a.rule === v.rule),
      )
    ) {
      wrong.rule = t(
        "There is an exception from this rule already. Remove it first.",
        "Von dieser Regel gibt es hier schon eine Ausnahme. Entfernen Sie sie zuerst.",
      );
    }
    setErrors(wrong);
    if (Object.keys(wrong).length) return;
    const words =
      off || !field || field === "max" || field === "max_words"
        ? null
        : [...((rule as unknown as Record<string, string[]>)[field] ?? []), ...lines(v.value)];
    const set = off ? { ...NOTHING, off: true } : { ...NOTHING, [field!]: words ?? number };
    const made = {
      rule: v.rule,
      set,
      reason: v.reason.trim(),
      approved_by: v.by.trim(),
      until: v.until || null,
    };
    change((w) =>
      setNetwork(w, {
        changes: [
          ...w.network.changes,
          { for: { region: null, location: v.place }, add: [], adjust: [made] },
        ],
      }),
    );
    onDone();
  }
  const input = (key: "value" | "reason" | "by" | "until", name: string) => (
    <Field label={name} error={errors[key]}>
      {(aria) => (
        <input
          {...aria}
          type={key === "until" ? "date" : "text"}
          value={v[key]}
          onChange={(e) => setV({ ...v, [key]: e.target.value })}
        />
      )}
    </Field>
  );
  return (
    <form noValidate onSubmit={submit} className="exception-form">
      <Field label={t("Location", "Standort")}>
        {(aria) => (
          <select {...aria} value={v.place} onChange={(e) => setV({ ...v, place: e.target.value })}>
            {n.locations.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t("Rule", "Regel")} error={errors.rule}>
        {(aria) => (
          <select
            {...aria}
            value={v.rule}
            onChange={(e) => setV({ ...v, rule: e.target.value, value: "" })}
          >
            {rules.map((r) => (
              <option key={r.id} value={r.id}>
                {describe(r, n, t)}
              </option>
            ))}
          </select>
        )}
      </Field>
      {field && (
        <label className="tick">
          <input
            type="checkbox"
            checked={v.off}
            onChange={(e) => setV({ ...v, off: e.target.checked })}
          />
          {t("The rule does not apply here at all", "Die Regel gilt hier gar nicht")}
        </label>
      )}
      {!off && input("value", label!)}
      {input("reason", t("Reason", "Grund"))}
      {input("by", t("Approved by", "Freigegeben von"))}
      {input("until", t("Until (optional)", "Bis (optional)"))}
      <div className="actions end">
        <Button onClick={onDone}>{t("Cancel", "Abbrechen")}</Button>
        <Button type="submit" look="primary">
          {t("Save exception", "Ausnahme speichern")}
        </Button>
      </div>
    </form>
  );
}
