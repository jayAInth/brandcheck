"use client";
import {
  BookOpen,
  ChevronDown,
  CircleHelp,
  Code,
  Download,
  FileText,
  FolderOpen,
  Languages,
  LayoutGrid,
  LayoutList,
  ListChecks,
  type LucideIcon,
  MapPin,
  Monitor,
  Moon,
  PanelLeftClose,
  PenLine,
  Printer,
  Search,
  ShieldCheck,
  SquarePen,
  Store,
  Sun,
  Undo2,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import type { Lang } from "@/engine/types";
import { draftRules, ruleCount } from "@/setup/results";
import { openExample, openOwn, setLang, setTheme, type Theme, useStore } from "@/setup/store";
import { Choice, IconButton, Item, LinkItem, Menu, MenuLabel, MenuLine, SubMenu } from "./kit";
import { useUi } from "./ui";

const REPO = "https://github.com/jayAInth/brandcheck";
const OTHERS = [
  ["AI Act Reader", "https://ai-act-reader-8ij0ig.amplify.app"],
  ["LLM cost gateway", "https://llm-cost-gateway.amplify.app"],
  ["German Chat Judge", "https://german-chat-judge.amplify.app"],
  ["Belegt", "https://belegt.amplify.app"],
  ["Attribution lab", "https://attribution-lab.amplify.app"],
] as const;

export const Mark = () => (
  <svg className="mark" viewBox="0 0 20 20" aria-hidden="true">
    <rect width="20" height="20" rx="5" />
    <path d="M5 7h10M5 11h4.5" />
    <path className="tick" d="m10.5 13 2 2 3.5-4" />
  </svg>
);

export function useThemes() {
  const { t } = useStore();
  return [
    ["light", t("Light", "Hell"), <Sun key="i" aria-hidden="true" />],
    ["dark", t("Dark", "Dunkel"), <Moon key="i" aria-hidden="true" />],
    ["system", t("As the device", "Wie das Gerät"), <Monitor key="i" aria-hidden="true" />],
  ] as const satisfies readonly (readonly [Theme, string, ReactNode])[];
}

function Entry({
  href,
  icon: Icon,
  count,
  children,
}: {
  href: string;
  icon: LucideIcon;
  count?: number;
  children: ReactNode;
}) {
  const path = usePathname();
  return (
    <li>
      <Link href={href} aria-current={path === href ? "page" : undefined}>
        <Icon aria-hidden="true" />
        <span>{children}</span>
        {count ? <span className="count">{count}</span> : null}
      </Link>
    </li>
  );
}

export function Sidebar({ onFold }: { onFold?: () => void }) {
  const { t, work, ready, isExample, lang, theme } = useStore();
  const ui = useUi();
  const router = useRouter();
  const themes = useThemes();
  const n = work.network;
  const named = ready && n.name !== "My company";
  return (
    <div className="sidebar">
      <div className="workspace">
        <Menu
          wide
          trigger={
            <button type="button" className="workspace-name">
              <Mark />
              <span>{named ? n.name : "Brandcheck"}</span>
              <ChevronDown aria-hidden="true" />
            </button>
          }
        >
          <MenuLabel>
            {isExample
              ? t("Example, everything made up", "Beispiel, alles erfunden")
              : t("Your set-up, kept in this browser", "Ihre Einrichtung, in diesem Browser")}
          </MenuLabel>
          <Item icon={Download} onSelect={ui.saveFile}>
            {t("Save set-up as a file", "Einrichtung als Datei sichern")}
          </Item>
          <Item icon={FolderOpen} onSelect={ui.openFile}>
            {t("Open a set-up file", "Einrichtungsdatei öffnen")}
          </Item>
          <MenuLine />
          {isExample ? (
            <Item
              icon={Undo2}
              onSelect={() => {
                openOwn();
                router.push("/rules");
              }}
            >
              {t("Back to my own set-up", "Zurück zu meiner Einrichtung")}
            </Item>
          ) : (
            <Item
              icon={Store}
              onSelect={() => void openExample().then(() => router.push("/overview"))}
            >
              {t("Open the example franchise", "Beispiel-Franchise öffnen")}
            </Item>
          )}
        </Menu>
        <IconButton
          icon={Search}
          label={t("Search", "Suchen")}
          keys="Ctrl K"
          onClick={ui.openSearch}
        />
        <IconButton
          icon={SquarePen}
          look="line"
          label={t("Add a text", "Text hinzufügen")}
          onClick={() => ui.openDialog("text")}
        />
      </div>
      <nav aria-label={t("Work", "Arbeitsbereiche")}>
        <ul>
          <Entry href="/" icon={PenLine}>
            {t("Quick check", "Schnelltest")}
          </Entry>
          <Entry href="/overview" icon={LayoutList}>
            {t("Overview", "Übersicht")}
          </Entry>
        </ul>
        <h2>{t("All locations", "Alle Standorte")}</h2>
        <ul>
          <Entry href="/locations" icon={MapPin} count={ready ? n.locations.length : 0}>
            {t("Locations", "Standorte")}
          </Entry>
          <Entry
            href="/rules"
            icon={ListChecks}
            count={ready ? ruleCount(n) + draftRules(n).length : 0}
          >
            {t("Rules", "Regeln")}
          </Entry>
          <Entry href="/texts" icon={FileText} count={ready ? work.texts.length : 0}>
            {t("Texts", "Texte")}
          </Entry>
          <Entry href="/report" icon={Printer}>
            {t("Report", "Bericht")}
          </Entry>
        </ul>
        <h2>{t("Learn", "Kennenlernen")}</h2>
        <ul>
          <Entry href="/examples" icon={Store}>
            {t("Examples", "Beispiele")}
          </Entry>
          <Entry href="/how-it-works" icon={BookOpen}>
            {t("How it works", "So funktioniert es")}
          </Entry>
        </ul>
      </nav>
      <div className="side-foot">
        <Menu
          trigger={
            <button type="button" className="btn plain">
              <CircleHelp aria-hidden="true" />
              <span>{t("About", "Über")}</span>
            </button>
          }
        >
          <MenuLabel>{t("Built by", "Gebaut von")} Jayanth Balaji Uppu</MenuLabel>
          <LinkItem icon={Code} href={REPO}>
            {t("Source code", "Quellcode")}
          </LinkItem>
          <LinkItem icon={ShieldCheck} href="/privacy">
            {t("Privacy", "Datenschutz")}
          </LinkItem>
          <SubMenu icon={LayoutGrid} label={t("Other apps", "Weitere Apps")}>
            {OTHERS.map(([name, url]) => (
              <LinkItem key={url} href={url}>
                {name}
              </LinkItem>
            ))}
          </SubMenu>
        </Menu>
        <span className="space" />
        <Menu
          align="end"
          trigger={
            <button
              type="button"
              className="icon-btn plain"
              aria-label="Language / Sprache"
              title="Language / Sprache"
            >
              <Languages aria-hidden="true" />
            </button>
          }
        >
          <Choice<Lang>
            value={lang}
            onChange={setLang}
            options={[
              ["en", "English"],
              ["de", "Deutsch"],
            ]}
          />
        </Menu>
        <Menu
          align="end"
          trigger={
            <button
              type="button"
              className="icon-btn plain"
              aria-label={t("Appearance", "Darstellung")}
              title={t("Appearance", "Darstellung")}
            >
              {theme === "dark" ? (
                <Moon aria-hidden="true" />
              ) : theme === "light" ? (
                <Sun aria-hidden="true" />
              ) : (
                <Monitor aria-hidden="true" />
              )}
            </button>
          }
        >
          <Choice<Theme> value={theme} onChange={setTheme} options={themes} />
        </Menu>
        {onFold && (
          <IconButton
            icon={PanelLeftClose}
            label={t("Fold the sidebar away", "Seitenleiste einklappen")}
            onClick={onFold}
          />
        )}
      </div>
    </div>
  );
}
