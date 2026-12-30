"use client";
/** The list beside the editor. The open card belongs to the highlighted words. */
import { Check, Copy as CopyIcon, Ellipsis, PencilLine } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { around, offerFor, type Remark } from "@/setup/quick";
import type { Lang, Location, Network } from "@/engine/types";
import { useT } from "@/setup/store";
import { plural } from "@/setup/words";
import { clip, familyOf, useSays } from "./findings";
import { Button, Item, Menu } from "./kit";

export type Family = "all" | "error" | "warning" | "info" | "tone";
export interface Scope {
  lang: Lang;
  today: string;
  place: Location;
  network: Network;
}
type Offer = NonNullable<ReturnType<typeof offerFor>>;

export function Suggestions({
  text,
  remarks,
  active,
  scope,
  fixes,
  dismissed,
  onPick,
  onAccept,
  onAcceptAll,
  onDismiss,
  onRestore,
  onEdit,
  children,
}: {
  text: string;
  remarks: Remark[];
  active: string | null;
  scope: Scope;
  /** How many ready-made corrections can go in at once. */
  fixes: number;
  dismissed: number;
  onPick: (key: string) => void;
  onAccept: (offer: Offer) => void;
  onAcceptAll: () => void;
  onDismiss: (key: string) => void;
  onRestore: () => void;
  onEdit: (r: Remark) => void;
  children?: ReactNode;
}) {
  const { t } = useT();
  const [only, setOnly] = useState<Family>("all");
  const counts = (f: Family) => remarks.filter((r) => familyOf(r) === f).length;
  const families = (
    [
      ["error", t("Must fix", "Muss")],
      ["warning", t("Should fix", "Sollte")],
      ["info", t("Look", "Hinweis")],
      ["tone", t("Tone", "Ton")],
    ] as [Family, string][]
  ).filter(([f]) => counts(f));
  const filter = families.some(([f]) => f === only) ? only : "all";
  const shown = remarks.filter((r) => filter === "all" || familyOf(r) === filter);
  return (
    <>
      {families.length > 1 && (
        <div className="families" role="group" aria-label={t("Show only", "Nur zeigen")}>
          {families.map(([f, name]) => (
            <button
              key={f}
              type="button"
              className={f}
              aria-pressed={filter === f}
              onClick={() => setOnly(filter === f ? "all" : f)}
            >
              <i aria-hidden="true" />
              <span>
                {name} {counts(f)}
              </span>
            </button>
          ))}
        </div>
      )}
      {children}
      {fixes > 1 && filter === "all" && (
        <button type="button" className="accept-all" onClick={onAcceptAll}>
          <Check aria-hidden="true" />
          {t(`Accept ${fixes} corrections at once`, `${fixes} Korrekturen auf einmal übernehmen`)}
        </button>
      )}
      <ol className="cards">
        {shown.map((r) => (
          <Card
            key={r.key}
            r={r}
            text={text}
            scope={scope}
            open={r.key === active}
            onPick={() => onPick(r.key)}
            onAccept={onAccept}
            onDismiss={() => onDismiss(r.key)}
            onEdit={() => onEdit(r)}
          />
        ))}
      </ol>
      {dismissed > 0 && (
        <p className="dismissed">
          {t(`${dismissed} dismissed.`, `${plural(dismissed, "Hinweis", "Hinweise")} verworfen.`)}{" "}
          <Button look="plain" onClick={onRestore}>
            {t("Show again", "Wieder zeigen")}
          </Button>
        </p>
      )}
    </>
  );
}

function Card({
  r,
  text,
  scope,
  open,
  onPick,
  onAccept,
  onDismiss,
  onEdit,
}: {
  r: Remark;
  text: string;
  scope: Scope;
  open: boolean;
  onPick: () => void;
  onAccept: (offer: Offer) => void;
  onDismiss: () => void;
  onEdit: () => void;
}) {
  const { t } = useT();
  const says = useSays();
  const item = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (open) item.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  const words = r.quote || r.fix?.replacement.trim() || says.kind(r);
  if (!open) {
    return (
      <li ref={item} className={`card ${familyOf(r)}`}>
        <button type="button" className="card-line" aria-expanded="false" onClick={onPick}>
          <i aria-hidden="true" />
          <b>{clip(words, 60)}</b>
          <span>{says.kind(r)}</span>
        </button>
      </li>
    );
  }
  const offer = offerFor(text, r, scope);
  const long = r.end - r.start > 90;
  const [before, after] = around(text, offer?.start ?? r.start, offer?.end ?? r.end);
  const old = text.slice(offer?.start ?? r.start, offer?.end ?? r.end);
  return (
    <li ref={item} className={`card open ${familyOf(r)}`}>
      <p className="card-top">
        <i aria-hidden="true" />
        <span>{says.weight(r)}</span>
        <span>{says.kind(r)}</span>
      </p>
      <p className="card-words" lang={scope.lang}>
        {!long && before}
        {old && (offer ? <del>{clip(old, 220)}</del> : <strong>{clip(old, 220)}</strong>)}
        {offer && (
          <>
            {old && " "}
            <ins>{offer.replacement.replace(/^\s+/, "")}</ins>
          </>
        )}
        {!long && after}
      </p>
      <p>{says.message(r)}</p>
      <p className="quiet">
        {t("Your rule:", "Ihre Regel:")} {says.rule(r, scope.network, scope.place)}
      </p>
      {offer?.fromModel && (
        <p className="quiet">
          {t(
            "The new wording is from an AI service. Read it before you accept it.",
            "Die neue Fassung ist von einem KI-Dienst. Lesen Sie sie, bevor Sie sie übernehmen.",
          )}
        </p>
      )}
      <div className="card-do">
        {offer ? (
          <Button look="primary" onClick={() => onAccept(offer)}>
            {t("Accept", "Übernehmen")}
          </Button>
        ) : (
          <Button look="line" icon={PencilLine} onClick={onEdit}>
            {t("Edit in the text", "Im Text ändern")}
          </Button>
        )}
        <Button look="plain" onClick={onDismiss}>
          {t("Dismiss", "Verwerfen")}
        </Button>
        {offer && (
          <Menu
            align="end"
            trigger={
              <button
                type="button"
                className="icon-btn plain"
                aria-label={t("More", "Mehr")}
                title={t("More", "Mehr")}
              >
                <Ellipsis aria-hidden="true" />
              </button>
            }
          >
            <Item icon={PencilLine} onSelect={onEdit}>
              {t("Edit in the text", "Im Text ändern")}
            </Item>
            <Item
              icon={CopyIcon}
              onSelect={() => void navigator.clipboard?.writeText(offer.replacement.trim())}
            >
              {t("Copy the new wording", "Neue Fassung kopieren")}
            </Item>
          </Menu>
        )}
      </div>
    </li>
  );
}
