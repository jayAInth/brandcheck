"use client";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { DETAILS, type Network } from "@/engine/types";
import { build, type Draft, type FormErrors, type OfferDraft, putOffer } from "@/setup/rules";
import { useStore } from "@/setup/store";
import { type AnyRule, channelName, DETAIL_NAMES, SEVERITY } from "@/setup/words";
import { Button } from "./kit";
import { day, Field } from "./parts";

type Put = (next: Partial<Draft>) => void;
type Props = { d: Draft; put: Put; errors: FormErrors };

function Terms({ d, put, errors }: Props) {
  const { t } = useStore();
  const last = useRef<HTMLInputElement>(null);
  const change = (i: number, next: Partial<Draft["terms"][number]>) =>
    put({ terms: d.terms.map((x, k) => (k === i ? { ...x, ...next } : x)) });
  return (
    <fieldset className="terms">
      <legend>{t("Words", "Wörter")}</legend>
      <p className="hint">
        {t(
          "A * at the end includes other endings: unique* also finds uniquely.",
          "Ein * am Ende erfasst auch andere Endungen: einzigartig* findet auch einzigartige.",
        )}
      </p>
      {d.terms.map((x, i) => (
        <div className="term" key={i}>
          <input
            ref={i === d.terms.length - 1 ? last : undefined}
            aria-label={t(`Word to avoid ${i + 1}`, `Zu vermeidendes Wort ${i + 1}`)}
            placeholder={t("Do not write", "Nicht schreiben")}
            value={x.term}
            aria-invalid={errors.terms && i === 0 ? true : undefined}
            onPaste={(e) => {
              const many = e.clipboardData
                .getData("text")
                .split(/[\n;]/)
                .map((v) => v.trim())
                .filter(Boolean);
              if (many.length < 2) return;
              e.preventDefault();
              const added = many.map((line) => {
                const [term = "", use = ""] = line.split("\t");
                return { term, use };
              });
              put({ terms: [...d.terms.filter((y, k) => k !== i || y.term), ...added] });
            }}
            onChange={(e) => change(i, { term: e.target.value })}
          />
          <input
            aria-label={t(`Write instead ${i + 1}`, `Stattdessen schreiben ${i + 1}`)}
            placeholder={t("Instead (optional)", "Stattdessen (optional)")}
            value={x.use}
            onChange={(e) => change(i, { use: e.target.value })}
          />
          {d.terms.length > 1 && (
            <Button
              look="plain"
              aria-label={t(`Remove ${x.term || i + 1}`, `${x.term || i + 1} entfernen`)}
              onClick={() => put({ terms: d.terms.filter((_, k) => k !== i) })}
            >
              {t("Remove", "Entfernen")}
            </Button>
          )}
        </div>
      ))}
      {errors.terms && (
        <p className="error" role="alert">
          {errors.terms}
        </p>
      )}
      <Button
        onClick={() => {
          put({ terms: [...d.terms, { term: "", use: "" }] });
          setTimeout(() => last.current?.focus());
        }}
      >
        {t("Add another word", "Weiteres Wort")}
      </Button>
    </fieldset>
  );
}

function Fields(props: Props) {
  const { d, put, errors } = props;
  const { t, work } = useStore();
  const area = (key: "names" | "when" | "notes", label: string, hint?: string) => (
    <Field label={label} hint={hint} error={errors[key]}>
      {(aria) => (
        <textarea
          {...aria}
          rows={3}
          value={d[key]}
          onChange={(e) => put({ [key]: e.target.value })}
        />
      )}
    </Field>
  );
  switch (d.kind) {
    case "banned_terms":
      return <Terms {...props} />;
    case "naming":
      return area(
        "names",
        t("Names, exactly as they are written", "Namen, genau wie sie geschrieben werden"),
        t(
          "One per line. Other spellings are found, such as “Wendel-Box” for “WendelBox”.",
          "Einer pro Zeile. Andere Schreibweisen werden gefunden, etwa „Wendel-Box“ für „WendelBox“.",
        ),
      );
    case "required_text":
      return (
        <>
          {area(
            "when",
            t("If a text contains one of these words", "Wenn eines dieser Wörter vorkommt"),
            t("One per line.", "Eines pro Zeile."),
          )}
          {area(
            "notes",
            t("it must also contain this note", "muss auch dieser Hinweis dabeistehen"),
            t(
              "Word for word. One line for each wording you accept.",
              "Wort für Wort. Eine Zeile je erlaubter Fassung.",
            ),
          )}
        </>
      );
    case "address":
      return (
        <Field label={t("German texts say", "Leser werden angesprochen mit")}>
          {(aria) => (
            <select
              {...aria}
              value={d.form}
              onChange={(e) => put({ form: e.target.value as Draft["form"] })}
            >
              <option>du</option>
              <option>Sie</option>
            </select>
          )}
        </Field>
      );
    case "sentence_length":
      return (
        <Field
          label={t("Most words in one sentence", "Höchstens Wörter pro Satz")}
          error={errors.maxWords}
        >
          {(aria) => (
            <input
              {...aria}
              inputMode="numeric"
              value={d.maxWords}
              onChange={(e) => put({ maxWords: e.target.value })}
            />
          )}
        </Field>
      );
    case "character_limit":
      return (
        <Field
          label={
            d.char === "!"
              ? t("Most exclamation marks in one text", "Höchstens Ausrufezeichen pro Text")
              : t(`Most “${d.char}” in one text`, `Höchstens „${d.char}“ pro Text`)
          }
          error={errors.max}
        >
          {(aria) => (
            <input
              {...aria}
              inputMode="numeric"
              value={d.max}
              onChange={(e) => put({ max: e.target.value })}
            />
          )}
        </Field>
      );
    case "judgement":
      return (
        <>
          <Field
            label={t("How should it sound, or not sound?", "Wie soll es klingen, wie nicht?")}
            hint={t(
              "One sentence. An AI service reads for it, and a person has to confirm what it finds.",
              "Ein Satz. Ein KI-Dienst liest darauf, und ein Mensch muss bestätigen, was er findet.",
            )}
            error={errors.tone}
          >
            {(aria) => (
              <textarea
                {...aria}
                rows={3}
                value={d.tone}
                onChange={(e) => put({ tone: e.target.value })}
              />
            )}
          </Field>
          <details open={Boolean(d.breaks || d.fine)}>
            <summary>
              {t("Add example sentences (optional)", "Beispielsätze ergänzen (optional)")}
            </summary>
            <Field
              label={t("Not like this", "So nicht")}
              hint={t("One per line.", "Einer pro Zeile.")}
              error={errors.breaks}
            >
              {(aria) => (
                <textarea
                  {...aria}
                  rows={2}
                  value={d.breaks}
                  onChange={(e) => put({ breaks: e.target.value })}
                />
              )}
            </Field>
            <Field label={t("This is fine", "So ist es gut")} error={errors.fine}>
              {(aria) => (
                <textarea
                  {...aria}
                  rows={2}
                  value={d.fine}
                  onChange={(e) => put({ fine: e.target.value })}
                />
              )}
            </Field>
          </details>
        </>
      );
    case "contact":
      return (
        <p>
          {t(
            "Every phone number, email and address in a text is compared with your list of locations. What is empty in the list is not compared.",
            "Jede Telefonnummer, E-Mail und Adresse in einem Text wird mit Ihrer Standortliste verglichen. Was in der Liste leer ist, wird nicht verglichen.",
          )}
        </p>
      );
    case "location_name":
      return (
        <p>
          {t(
            "Each location’s own name has to be written as in your list.",
            "Der eigene Name eines Standorts muss wie in Ihrer Liste geschrieben sein.",
          )}
        </p>
      );
    case "required_details":
      return (
        <>
          <Ticks
            legend={t("These details must appear", "Diese Angaben müssen vorkommen")}
            options={DETAILS.map((x) => [x, t(...DETAIL_NAMES[x]!)])}
            chosen={d.details}
            onChange={(details) => put({ details })}
            error={errors.details}
          />
          <Ticks
            legend={t(
              "in texts of this kind (none means all)",
              "in diesen Texten (keine Auswahl heißt alle)",
            )}
            options={work.network.channels.map((c) => [c, channelName(c, t)])}
            chosen={d.channels}
            onChange={(channels) => put({ channels })}
          />
        </>
      );
    case "offers":
      return (
        <details>
          <summary>
            {t("Prices that are not on the list", "Preise, die nicht in der Liste stehen")}
          </summary>
          <Field
            label={t(
              "Report other discounts in sentences with",
              "Andere Rabatte melden in Sätzen mit",
            )}
            hint={t(
              "Words with commas. Leave it empty to ignore them.",
              "Wörter mit Komma. Leer lassen, um sie zu ignorieren.",
            )}
          >
            {(aria) => (
              <input
                {...aria}
                value={d.discountWords}
                onChange={(e) => put({ discountWords: e.target.value })}
              />
            )}
          </Field>
          <Field
            label={t("Report other prices in sentences with", "Andere Preise melden in Sätzen mit")}
            hint={t(
              "For example your products. The ferry ticket next to them is then left alone.",
              "Zum Beispiel Ihre Produkte. Das Fährticket daneben bleibt dann in Ruhe.",
            )}
          >
            {(aria) => (
              <input
                {...aria}
                value={d.priceWords}
                onChange={(e) => put({ priceWords: e.target.value })}
              />
            )}
          </Field>
        </details>
      );
  }
}

export function Ticks({
  legend,
  options,
  chosen,
  onChange,
  error,
}: {
  legend: string;
  options: [string, string][];
  chosen: string[];
  onChange: (next: string[]) => void;
  error?: string;
}) {
  return (
    <fieldset className="ticks">
      <legend>{legend}</legend>
      {options.map(([value, name]) => (
        <label key={value} className="tick">
          <input
            type="checkbox"
            checked={chosen.includes(value)}
            onChange={(e) =>
              onChange(e.target.checked ? [...chosen, value] : chosen.filter((v) => v !== value))
            }
          />
          {name}
        </label>
      ))}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** Offers are edited in a copy and saved together with the rule. */
function Offers({
  n,
  onChange,
  today,
}: {
  n: Network;
  onChange: (n: Network) => void;
  today: string;
}) {
  const { t, lang } = useStore();
  const blank: OfferDraft = {
    id: null,
    name: "",
    terms: "",
    prices: "",
    discounts: "",
    from: `${today.slice(0, 4)}-01-01`,
    to: "",
    locations: [],
  };
  const [o, setO] = useState<OfferDraft | null>(n.offers.length ? null : blank);
  const [errors, setErrors] = useState<Partial<Record<keyof OfferDraft, string>>>({});
  const input = (
    key: "name" | "terms" | "prices" | "discounts" | "from" | "to",
    label: string,
    hint?: string,
  ) => (
    <Field label={label} hint={hint} error={errors[key]}>
      {(aria) => (
        <input
          {...aria}
          type={key === "from" || key === "to" ? "date" : "text"}
          value={o![key]}
          onChange={(e) => setO({ ...o!, [key]: e.target.value })}
        />
      )}
    </Field>
  );
  const number = (v: number) =>
    v.toLocaleString(lang === "de" ? "de-DE" : "en-GB", { useGrouping: false });
  return (
    <fieldset className="offers">
      <legend>{t("Your offers", "Ihre Angebote")}</legend>
      {n.offers.length > 0 && (
        <ul className="rows">
          {n.offers.map((x) => (
            <li key={x.id} className="offer">
              <span>
                <b>{x.name}</b>{" "}
                {[
                  ...x.prices.map((p) => `${number(p)} €`),
                  ...x.discounts.map((p) => `${number(p)} %`),
                ].join(", ")}
                <small>
                  {t("from", "ab")} {day(x.valid_from, lang)}
                  {x.valid_to && ` ${t("to", "bis")} ${day(x.valid_to, lang)}`}
                  {x.only_for && `, ${t("only some locations", "nur bestimmte Standorte")}`}
                </small>
              </span>
              <Button
                look="plain"
                onClick={() => {
                  setErrors({});
                  setO({
                    id: x.id,
                    name: x.name,
                    terms: x.terms.join(", "),
                    prices: x.prices.map(number).join("; "),
                    discounts: x.discounts.map(number).join("; "),
                    from: x.valid_from,
                    to: x.valid_to ?? "",
                    locations: x.only_for?.locations ?? [],
                  });
                }}
              >
                {t("Change", "Ändern")}
              </Button>
              <Button
                look="plain"
                onClick={() => onChange({ ...n, offers: n.offers.filter((y) => y.id !== x.id) })}
              >
                {t("Remove", "Entfernen")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {!o && <Button onClick={() => setO(blank)}>{t("Add an offer", "Angebot hinzufügen")}</Button>}
      {o && (
        <div className="offer-form">
          {input("name", t("Name of the offer", "Name des Angebots"))}
          {input(
            "terms",
            t("Words that name it in a text (optional)", "Wörter dafür im Text (optional)"),
            t(
              "With commas. Without an entry, its name is used.",
              "Mit Komma. Ohne Eintrag gilt der Name.",
            ),
          )}
          <div className="pair">
            {input("prices", t("Price in euros", "Preis in Euro"))}
            {input("discounts", t("Discount in percent", "Rabatt in Prozent"))}
          </div>
          <div className="pair">
            {input("from", t("First day", "Erster Tag"))}
            {input("to", t("Last day (optional)", "Letzter Tag (optional)"))}
          </div>
          {n.locations.length > 0 && (
            <details open={o.locations.length > 0}>
              <summary>{t("Only for some locations", "Nur für bestimmte Standorte")}</summary>
              <Ticks
                legend={t(
                  "Locations with this offer (none means all)",
                  "Standorte mit diesem Angebot (keine Auswahl heißt alle)",
                )}
                options={n.locations.map((p) => [p.id, p.name])}
                chosen={o.locations}
                onChange={(locations) => setO({ ...o, locations })}
              />
            </details>
          )}
          <div className="actions">
            <Button
              onClick={() => {
                const done = putOffer(n, o, t);
                setErrors(done.errors ?? {});
                if (done.network) {
                  onChange(done.network);
                  setO(null);
                }
              }}
            >
              {o.id
                ? t("Keep the change", "Änderung übernehmen")
                : t("Add to the list", "In die Liste")}
            </Button>
            {n.offers.length > 0 && (
              <Button look="plain" onClick={() => setO(null)}>
                {t("Cancel", "Abbrechen")}
              </Button>
            )}
          </div>
        </div>
      )}
    </fieldset>
  );
}

export function RuleForm({
  start,
  onSave,
  onCancel,
  onTry,
}: {
  start: Draft;
  onSave: (rule: AnyRule, offers: Network["offers"]) => void;
  onCancel: () => void;
  /** Gets the rule while somebody types, for the test box. */
  onTry: (rule: AnyRule | null, offers: Network["offers"]) => void;
}) {
  const { t, work, today } = useStore();
  const [d, setD] = useState(start);
  const [n, setN] = useState(work.network);
  const [errors, setErrors] = useState<FormErrors>({});
  const form = useRef<HTMLFormElement>(null);
  const put: Put = (next) => {
    setD((x) => ({ ...x, ...next }));
    setErrors({});
  };
  useEffect(() => {
    form.current?.querySelector<HTMLElement>("input, textarea, select")?.focus();
  }, []);
  useEffect(() => {
    const made = build(d, n, t);
    onTry("rule" in made ? made.rule : null, n.offers);
    // `t` and `onTry` change with every render and say nothing new.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, n]);

  function save(e: FormEvent) {
    e.preventDefault();
    const made = build(d, n, t);
    if ("rule" in made) return onSave(made.rule, n.offers);
    setErrors(made.errors);
    setTimeout(() => form.current?.querySelector<HTMLElement>("[aria-invalid]")?.focus());
  }
  const own = ["contact", "location_name", "required_details", "offers"].includes(d.kind);
  return (
    <form ref={form} className="rule-form" noValidate onSubmit={save}>
      {d.approval?.source_quote && (
        <p className="source">
          {t("From your guide:", "Aus Ihrem Leitfaden:")} <q>{d.approval.source_quote}</q>
        </p>
      )}
      {d.kind === "offers" && <Offers n={n} onChange={setN} today={today} />}
      <Fields d={d} put={put} errors={errors} />
      <Field
        label={t("Why? Locations read this", "Warum? Das lesen die Standorte")}
        error={errors.why}
      >
        {(aria) => (
          <input
            {...aria}
            value={d.why}
            onChange={(e) => put({ why: e.target.value, why_de: null })}
          />
        )}
      </Field>
      <Field label={t("How serious is it?", "Wie wichtig ist es?")}>
        {(aria) => (
          <select
            {...aria}
            value={d.severity}
            onChange={(e) => put({ severity: e.target.value as Draft["severity"] })}
          >
            {(
              ["error", "warning", ...(d.severity === "info" ? (["info"] as const) : [])] as const
            ).map((s) => (
              <option key={s} value={s}>
                {t(...SEVERITY[s])}
              </option>
            ))}
          </select>
        )}
      </Field>
      {!own && d.kind !== "address" && (
        <Field label={t("Applies to", "Gilt für")}>
          {(aria) => (
            <select
              {...aria}
              value={d.langs}
              onChange={(e) => put({ langs: e.target.value as Draft["langs"] })}
            >
              <option value="both">
                {t("German and English texts", "deutsche und englische Texte")}
              </option>
              <option value="de">{t("German texts", "deutsche Texte")}</option>
              <option value="en">{t("English texts", "englische Texte")}</option>
            </select>
          )}
        </Field>
      )}
      {!own && (
        <label className="tick">
          <input
            type="checkbox"
            checked={d.adjustable}
            onChange={(e) => put({ adjustable: e.target.checked })}
          />
          {t(
            "A location may get an exception from this rule",
            "Ein Standort darf eine Ausnahme von dieser Regel bekommen",
          )}
        </label>
      )}
      <div className="actions">
        <Button type="submit" look="primary">
          {t("Save rule", "Regel speichern")}
        </Button>
        <Button onClick={onCancel}>{t("Cancel", "Abbrechen")}</Button>
      </div>
    </form>
  );
}
