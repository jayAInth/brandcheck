"use client";
/** Everything by keyboard: pages, actions, locations and texts. */
import { Command } from "cmdk";
import {
  BookOpen,
  Download,
  FilePlus2,
  FileText,
  FolderOpen,
  Languages,
  LayoutList,
  ListChecks,
  type LucideIcon,
  MapPin,
  MapPinPlus,
  Moon,
  PenLine,
  Printer,
  Sparkles,
  Store,
  Sun,
} from "lucide-react";
import { useState } from "react";
import { ruleCount } from "@/setup/results";
import { openExample, setLang, setTheme, useStore } from "@/setup/store";
import { type Kind, KINDS } from "@/setup/words";
import { KIND_ICONS } from "./icons";
import { Modal } from "./kit";
import { useGo, useUi } from "./ui";

export function CommandMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useStore();
  return (
    <Modal open={open} onClose={onClose} title={t("Search", "Suchen")} headless>
      <List onClose={onClose} />
    </Modal>
  );
}

/** Every word has to be there. Guessing at letters in between finds too much. */
function rank(value: string, search: string, also: string[] = []): number {
  const name = value.toLowerCase();
  const all = [name, ...also].join(" ").toLowerCase();
  const wanted = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (!wanted.every((w) => all.includes(w))) return 0;
  return name.startsWith(wanted[0] ?? "") ? 1 : name.includes(` ${wanted[0]}`) ? 0.8 : 0.5;
}

function List({ onClose }: { onClose: () => void }) {
  const { t, work, lang } = useStore();
  const ui = useUi();
  const go = useGo();
  const [q, setQ] = useState("");
  const entry = (icon: LucideIcon, name: string, run: () => void, also: string[] = []) => {
    const Icon = icon;
    return (
      <Command.Item
        key={name}
        value={name}
        keywords={also}
        onSelect={() => {
          onClose();
          run();
        }}
      >
        <Icon aria-hidden="true" />
        <span>{name}</span>
      </Command.Item>
    );
  };
  const checked = work.texts.length > 0 && ruleCount(work.network) > 0;
  const needle = q.trim().toLowerCase();
  const texts =
    needle.length > 2
      ? work.texts.filter((x) => x.text.toLowerCase().includes(needle)).slice(0, 6)
      : [];
  const dark = document.documentElement.dataset.theme === "dark";
  return (
    <Command label={t("Search", "Suchen")} loop filter={rank}>
      <Command.Input
        value={q}
        onValueChange={setQ}
        placeholder={t("Search or do something", "Suchen oder etwas tun")}
      />
      <Command.List>
        <Command.Empty>{t("Nothing found.", "Nichts gefunden.")}</Command.Empty>
        <Command.Group heading={t("Go to", "Öffnen")}>
          {entry(PenLine, t("Quick check", "Schnelltest"), () => go("/"))}
          {entry(LayoutList, t("Overview", "Übersicht"), () => go("/overview"))}
          {entry(MapPin, t("Locations", "Standorte"), () => go("/locations"))}
          {entry(ListChecks, t("Rules", "Regeln"), () => go("/rules"))}
          {entry(FileText, t("Texts", "Texte"), () => go("/texts"))}
          {entry(Printer, t("Report", "Bericht"), () => go("/report"))}
          {entry(BookOpen, t("How it works", "So funktioniert es"), () => go("/how-it-works"))}
        </Command.Group>
        <Command.Group heading={t("Do", "Tun")}>
          {entry(FilePlus2, t("Add a text", "Text hinzufügen"), () => ui.openDialog("text"))}
          {entry(FilePlus2, t("Import texts", "Texte importieren"), () => ui.openDialog("texts"), [
            "csv",
          ])}
          {entry(MapPinPlus, t("Import locations", "Standorte importieren"), () =>
            ui.openDialog("locations"),
          )}
          {entry(
            Sparkles,
            t("Draft rules from a brand guide", "Regeln aus einem Leitfaden entwerfen"),
            () => go("/rules#add:guide"),
          )}
          {entry(
            Store,
            t("Open the example franchise", "Beispiel-Franchise öffnen"),
            () => void openExample().then(() => go("/overview")),
          )}
          {entry(
            Download,
            t("Save set-up as a file", "Einrichtung als Datei sichern"),
            ui.saveFile,
          )}
          {entry(FolderOpen, t("Open a set-up file", "Einrichtungsdatei öffnen"), ui.openFile)}
          {entry(
            dark ? Sun : Moon,
            dark
              ? t("Switch to light", "Helle Darstellung")
              : t("Switch to dark", "Dunkle Darstellung"),
            () => setTheme(dark ? "light" : "dark"),
          )}
          {entry(Languages, lang === "de" ? "English" : "Deutsch", () =>
            setLang(lang === "de" ? "en" : "de"),
          )}
        </Command.Group>
        {needle && (
          <Command.Group heading={t("New rule", "Neue Regel")}>
            {(Object.keys(KINDS) as Kind[]).map((k) =>
              entry(
                KIND_ICONS[k],
                `${t("New rule", "Neue Regel")}: ${t(...KINDS[k].name)}`,
                () => go(`/rules#add:${k}`),
                [t(...KINDS[k].hint)],
              ),
            )}
          </Command.Group>
        )}
        {work.network.locations.length > 0 && (
          <Command.Group heading={t("Locations", "Standorte")}>
            {work.network.locations
              .slice(0, 300)
              .map((p) =>
                entry(MapPin, p.name, () => go(`/${checked ? "overview" : "locations"}#${p.id}`), [
                  p.city,
                ]),
              )}
          </Command.Group>
        )}
        {texts.length > 0 && (
          <Command.Group heading={t("Texts", "Texte")} forceMount>
            {texts.map((x) => (
              <Command.Item
                key={x.id}
                forceMount
                value={`text ${x.id}`}
                onSelect={() => {
                  onClose();
                  go(`/texts#${x.id}`);
                }}
              >
                <FileText aria-hidden="true" />
                <span>{x.text}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
      </Command.List>
    </Command>
  );
}
