"use client";
import { FileUp, MapPin, MapPinPlus, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import type { Location } from "@/engine/types";
import { ruleCount } from "@/setup/results";
import { change, useStore } from "@/setup/store";
import { plural } from "@/setup/words";
import { blankLocation, freeId, removeLocation, sameName, setNetwork } from "@/setup/work";
import { Exceptions } from "./Exceptions";
import { type Cell, CELLS, useCellNames, valuesOf } from "./ImportLocations";
import { Button, Empty, IconButton, PageHead, Side, Skeleton } from "./kit";
import { Field } from "./parts";
import { ExampleButton } from "./Shell";
import { setHash, useHash, useUi } from "./ui";

const list = (v: string) =>
  v
    .split(/[,;]/)
    .map((x) => x.trim())
    .filter(Boolean);
const put = (p: Location, v: Record<Cell, string>): Location => ({
  ...p,
  name: v.name.trim(),
  street: v.street.trim(),
  postcode: v.postcode.trim(),
  city: v.city.trim(),
  phones: list(v.phone),
  emails: list(v.email),
  legal_name: v.legal_name.trim(),
});

const NEW = "+";

export function LocationsPage() {
  const { t, lang, work, ready } = useStore();
  const ui = useUi();
  const id = useHash();
  const [q, setQ] = useState("");
  const title = t("Locations", "Standorte");
  if (!ready) return <Skeleton icon={MapPin} title={title} />;
  const { locations } = work.network;
  const open = locations.find((p) => p.id === id) ?? null;
  const texts = new Map<string, number>();
  for (const x of work.texts) texts.set(x.location, (texts.get(x.location) ?? 0) + 1);
  const needle = q.trim().toLowerCase();
  const shown = locations
    .filter((p) => [p.name, p.city, p.street].join(" ").toLowerCase().includes(needle))
    .sort((a, b) => a.name.localeCompare(b.name, lang));
  const remove = (p: Location) => {
    const n = texts.get(p.id) ?? 0;
    setHash("");
    change(
      (w) => removeLocation(w, p.id),
      n
        ? t(
            `${p.name} and ${plural(n, "text", "texts")} were removed.`,
            `${p.name} und ${plural(n, "Text", "Texte")} wurden entfernt.`,
          )
        : t(`${p.name} was removed.`, `${p.name} wurde entfernt.`),
    );
  };
  return (
    <div className="page">
      <PageHead icon={MapPin} title={title}>
        <Button icon={FileUp} onClick={() => ui.openDialog("locations")}>
          {t("Import", "Importieren")}
        </Button>
        <Button look="primary" icon={MapPinPlus} onClick={() => setHash(NEW)}>
          {t("New location", "Neuer Standort")}
        </Button>
      </PageHead>
      {locations.length > 0 && (
        <div className="toolbar">
          <SearchField value={q} onChange={setQ} label={t("Find a location", "Standort finden")} />
          <p className="toolbar-says">
            {ruleCount(work.network) ? (
              !work.texts.length && <Link href="/texts">{t("Next: texts", "Weiter: Texte")}</Link>
            ) : (
              <Link href="/rules">
                {t("There are no rules yet. Add rules", "Noch keine Regeln. Regeln hinzufügen")}
              </Link>
            )}
          </p>
        </div>
      )}
      <div className="desk">
        <div className="page-main" tabIndex={-1}>
          {!locations.length && (
            <Empty icon={MapPin} title={t("No locations yet", "Noch keine Standorte")}>
              <p>
                {t(
                  "Only the name is needed. With phone, email and address, texts can be compared with them.",
                  "Nur der Name muss sein. Mit Telefon, E-Mail und Adresse lassen sich Texte damit vergleichen.",
                )}
              </p>
              <div className="actions">
                <Button icon={FileUp} onClick={() => ui.openDialog("locations")}>
                  {t("Paste from a spreadsheet", "Aus einer Tabelle einfügen")}
                </Button>
                <ExampleButton />
              </div>
            </Empty>
          )}
          {locations.length > 0 && (
            <ul className="places">
              {shown.map((p) => (
                <li key={p.id}>
                  <a
                    className="row"
                    href={`#${p.id}`}
                    aria-current={p.id === id ? "true" : undefined}
                  >
                    <MapPin aria-hidden="true" />
                    <span className="row-name">{p.name}</span>
                    <span className="row-says">
                      {[p.street, [p.postcode, p.city].filter(Boolean).join(" ")]
                        .filter(Boolean)
                        .join(", ") || t("no address", "keine Adresse")}
                    </span>
                    <span className="row-phone">
                      {p.phones[0] ?? t("no phone", "kein Telefon")}
                    </span>
                    <span className="row-email">{p.emails[0] ?? ""}</span>
                    <span className="row-amount">
                      {plural(texts.get(p.id) ?? 0, t("text", "Text"), t("texts", "Texte"))}
                    </span>
                  </a>
                </li>
              ))}
              {!shown.length && (
                <li className="no-match">{t("No location matches.", "Kein Standort passt.")}</li>
              )}
            </ul>
          )}
          {locations.length > 0 && <Exceptions />}
        </div>
        <Side
          title={open ? open.name : t("New location", "Neuer Standort")}
          open={open !== null || id === NEW}
          onClose={() => setHash("")}
          actions={
            open && (
              <IconButton
                icon={Trash2}
                label={t(`Remove ${open.name}`, `${open.name} entfernen`)}
                onClick={() => remove(open)}
              />
            )
          }
        >
          <PlaceForm key={open?.id ?? NEW} place={open} />
          {open && texts.has(open.id) && ruleCount(work.network) > 0 && (
            <p>
              <Link href={`/overview#${open.id}`}>
                {t("See what was found here", "Ansehen, was hier gefunden wurde")}
              </Link>
            </p>
          )}
        </Side>
      </div>
    </div>
  );
}

export function SearchField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <label className="search">
      <Search aria-hidden="true" />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

/** Changes are saved when the focus leaves a field. A new location is added with the button. */
function PlaceForm({ place }: { place: Location | null }) {
  const { t, lang, work } = useStore();
  const names = useCellNames();
  const blank = blankLocation("", "", lang);
  const [v, setV] = useState(valuesOf(place ?? blank));
  const [error, setError] = useState("");
  const name = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (place) setV(valuesOf(place));
    else name.current?.focus();
  }, [place]);

  function save(): boolean {
    const next = put(place ?? blank, v);
    if (!/[\p{L}\p{N}]/u.test(next.name)) {
      setError(t("A location needs a name.", "Ein Standort braucht einen Namen."));
      return false;
    }
    if (work.network.locations.some((p) => p.id !== place?.id && sameName(p, next.name))) {
      setError(t("This name is in the list already.", "Dieser Name steht schon in der Liste."));
      return false;
    }
    setError("");
    if (place) {
      if (JSON.stringify(next) !== JSON.stringify(place)) {
        change((w) =>
          setNetwork(w, {
            locations: w.network.locations.map((p) => (p.id === place.id ? next : p)),
          }),
        );
      }
      return true;
    }
    change(
      (w) => {
        const { locations } = w.network;
        const used = locations.map((p) => p.id);
        const made = { ...next, id: freeId(next.name, used, "location") };
        return setNetwork(w, { locations: [...locations, made] });
      },
      t(`${next.name} was added.`, `${next.name} wurde hinzugefügt.`),
    );
    setV(valuesOf(blank));
    return true;
  }
  return (
    <form
      noValidate
      className="place-form"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        save();
        name.current?.focus();
      }}
    >
      {CELLS.map((c) => (
        <Field key={c} label={names[c]} error={c === "name" ? error : undefined}>
          {(aria) => (
            <input
              {...aria}
              ref={c === "name" ? name : undefined}
              value={v[c]}
              onChange={(e) => setV({ ...v, [c]: e.target.value })}
              onBlur={() => place && save()}
            />
          )}
        </Field>
      ))}
      {place ? (
        <p className="quiet">
          {t("Changes are saved at once.", "Änderungen werden sofort gespeichert.")}
        </p>
      ) : (
        <div className="actions">
          <Button type="submit" look="primary">
            {t("Add location", "Standort hinzufügen")}
          </Button>
        </div>
      )}
    </form>
  );
}
