"use client";
import {
  Calendar,
  Check,
  ListChecks,
  ListFilter,
  LayoutList,
  MapPin,
  PanelRight,
  Printer,
  X,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import type { LocationView } from "@/engine/network";
import { type Group, groupOf, GROUPS, isOpen, ruleCount } from "@/setup/results";
import { useT } from "@/setup/store";
import { type Kind, KINDS, plural, type T } from "@/setup/words";
import { KIND_ICONS } from "./icons";
import {
  Button,
  Chip,
  Choice,
  Empty,
  IconButton,
  KindIcon,
  Menu,
  PageHead,
  PillTabs,
  SeverityIcon,
  Side,
  Skeleton,
  StatusIcon,
  SubMenu,
  useMedia,
} from "./kit";
import { LocationDetail } from "./LocationDetail";
import { day, month } from "./parts";
import { ExampleButton } from "./Shell";
import { ToneRun } from "./ToneRun";
import { useHash } from "./ui";
import { type OverviewData, useOverview, verdict } from "./useOverview";

export const GROUP_NAMES: Record<Group, [string, string]> = {
  fix: ["Fix first", "Zuerst ändern"],
  look: ["Have a look", "Ansehen"],
  clear: ["Nothing open", "Nichts offen"],
  little: ["Too little to judge", "Zu wenig für ein Urteil"],
  nothing: ["Nothing checked", "Nichts geprüft"],
};

export function OverviewPage() {
  const data = useOverview();
  const { t, ready, work, overview, lang } = data;
  const id = useHash();
  const wide = useMedia("(min-width: 1280px)");
  const [group, setGroup] = useState<Group | "">("");
  const [kind, setKind] = useState<Kind | "">("");
  const [details, setDetails] = useState<boolean | null>(null);
  const title = t("Overview", "Übersicht");
  if (!ready) return <Skeleton icon={LayoutList} title={title} />;
  if (!work.texts.length || !ruleCount(work.network)) return <Begin data={data} title={title} />;

  const inOrder = GROUPS.flatMap((g) =>
    overview.views
      .filter((v) => groupOf(v) === g)
      .sort((a, b) => a.place.name.localeCompare(b.place.name, lang)),
  );
  const chosen = inOrder.find((v) => v.place.id === id);
  if (chosen) {
    return (
      <LocationDetail
        key={`${chosen.place.id}${data.month}`}
        view={chosen}
        data={data}
        order={inOrder}
      />
    );
  }
  const has = (v: LocationView, k: string) => v.cases.some((c) => isOpen(c) && c.rule_type === k);
  const shown = inOrder.filter((v) => (!group || groupOf(v) === group) && (!kind || has(v, kind)));
  const count = (g: Group) => inOrder.filter((v) => groupOf(v) === g).length;
  const kinds = (Object.keys(KINDS) as Kind[])
    .map((k) => {
      const n = inOrder.flatMap((v) => v.cases).filter((c) => isOpen(c) && c.rule_type === k);
      return [k, n.length] as const;
    })
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  const most = kinds[0]?.[1] ?? 1;
  const first = count("fix");
  const { period } = overview;
  const open = details ?? wide;
  const groups = GROUPS.filter((g) => count(g));
  return (
    <div className="page">
      <PageHead
        icon={LayoutList}
        title={title}
        tabs={
          <PillTabs<Group | "">
            label={t("Show", "Zeigen")}
            value={group}
            onChange={setGroup}
            options={[
              ["", t("All", "Alle"), inOrder.length],
              ...groups
                .slice(0, 3)
                .map((g) => [g, t(...GROUP_NAMES[g]), count(g)] as [Group, string, number]),
            ]}
          />
        }
      >
        <Link className="btn line" href={data.month ? `/report#${data.month}` : "/report"}>
          <Printer aria-hidden="true" />
          <span>{t("Report", "Bericht")}</span>
        </Link>
        <IconButton
          icon={PanelRight}
          label={t("Summary", "Zusammenfassung")}
          aria-pressed={open}
          onClick={() => setDetails(!open)}
        />
      </PageHead>
      <div className="toolbar">
        <Menu
          trigger={
            <Button look="plain" icon={ListFilter}>
              {t("Filter", "Filter")}
            </Button>
          }
        >
          <SubMenu icon={ListChecks} label={t("Rule", "Regel")}>
            <Choice<Kind | "">
              value={kind}
              onChange={setKind}
              options={[
                ["", t("Any rule", "Jede Regel")],
                ...kinds.map(
                  ([k]) =>
                    [k, t(...KINDS[k].name), <KindIcon key="i" kind={k} />] as [
                      Kind,
                      string,
                      ReactNode,
                    ],
                ),
              ]}
            />
          </SubMenu>
          <SubMenu icon={Check} label={t("Result", "Ergebnis")}>
            <Choice<Group | "">
              value={group}
              onChange={setGroup}
              options={[
                ["", t("Any result", "Jedes Ergebnis")],
                ...groups.map(
                  (g) =>
                    [g, t(...GROUP_NAMES[g]), <StatusIcon key="i" group={g} />] as [
                      Group,
                      string,
                      ReactNode,
                    ],
                ),
              ]}
            />
          </SubMenu>
          {data.months.length > 1 && (
            <SubMenu icon={Calendar} label={t("Month", "Monat")}>
              <Choice
                value={data.month}
                onChange={data.setMonth}
                options={[
                  ["", t("All months", "Alle Monate")],
                  ...data.months.map((m) => [m, month(m, lang)] as [string, string]),
                ]}
              />
            </SubMenu>
          )}
        </Menu>
        {kind && (
          <FilterChip
            name={t("Rule", "Regel")}
            value={t(...KINDS[kind].name)}
            onClear={() => setKind("")}
          />
        )}
        {group && (
          <FilterChip
            name={t("Result", "Ergebnis")}
            value={t(...GROUP_NAMES[group])}
            onClear={() => setGroup("")}
          />
        )}
        {data.month && (
          <FilterChip
            name={t("Month", "Monat")}
            value={month(data.month, lang)}
            onClear={() => data.setMonth("")}
          />
        )}
        <p className="toolbar-says">
          {first
            ? t(
                `${plural(first, "location has", "locations have")} something that must be fixed.`,
                `${plural(first, "Standort hat", "Standorte haben")} etwas, das geändert werden muss.`,
              )
            : count("look")
              ? t(
                  "Nothing that must be fixed. A few things to look at.",
                  "Nichts, was geändert werden muss. Einiges zum Ansehen.",
                )
              : t(
                  "Nothing is open in the texts that were checked.",
                  "In den geprüften Texten ist nichts offen.",
                )}
        </p>
      </div>
      <div className="desk">
        <div className="page-main" tabIndex={-1}>
          <ToneRun data={data} />
          {GROUPS.map((g) => {
            const views = shown.filter((v) => groupOf(v) === g);
            if (!views.length) return null;
            return (
              <section
                key={g}
                className={`group places-by-result ${g}`}
                aria-label={t(...GROUP_NAMES[g])}
              >
                <h2 className="group-head">
                  <StatusIcon group={g} />
                  {t(...GROUP_NAMES[g])} <span>{views.length}</span>
                </h2>
                <ul>
                  {views.map((v) => (
                    <PlaceRow key={v.place.id} v={v} data={data} />
                  ))}
                </ul>
              </section>
            );
          })}
          {!shown.length && (
            <Empty icon={ListFilter} title={t("Nothing matches", "Nichts passt")}>
              <Button
                onClick={() => {
                  setGroup("");
                  setKind("");
                }}
              >
                {t("Clear the filters", "Filter entfernen")}
              </Button>
            </Empty>
          )}
        </div>
        <Side title={t("Summary", "Zusammenfassung")} open={open} onClose={() => setDetails(false)}>
          <p>
            {t(
              `${plural(period.items.length, "text", "texts")}, ${day(period.from, lang)} to ${day(period.to, lang)}, checked with ${plural(ruleCount(work.network), "rule", "rules")}.`,
              `${plural(period.items.length, "Text", "Texte")}, ${day(period.from, lang)} bis ${day(period.to, lang)}, geprüft mit ${plural(ruleCount(work.network), "Regel", "Regeln")}.`,
            )}
          </p>
          <h3>{t("Open points by rule", "Offene Punkte nach Regel")}</h3>
          {!kinds.length && <p className="quiet">{t("None.", "Keine.")}</p>}
          <ul className="tally">
            {kinds.map(([k, n]) => (
              <li key={k}>
                <button
                  type="button"
                  aria-pressed={kind === k}
                  onClick={() => setKind(kind === k ? "" : k)}
                >
                  <KindIcon kind={k} />
                  <span>{t(...KINDS[k].name)}</span>
                  <b>{n}</b>
                  <i style={{ width: `${(n / most) * 100}%` }} />
                </button>
              </li>
            ))}
          </ul>
          <h3>{t("Locations by result", "Standorte nach Ergebnis")}</h3>
          <ul className="tally">
            {groups.map((g) => (
              <li key={g}>
                <button
                  type="button"
                  aria-pressed={group === g}
                  onClick={() => setGroup(group === g ? "" : g)}
                >
                  <StatusIcon group={g} />
                  <span>{t(...GROUP_NAMES[g])}</span>
                  <b>{count(g)}</b>
                </button>
              </li>
            ))}
          </ul>
          <p className="quiet">
            {t(
              `No ranking: within a group the order is alphabetical. Under ${work.network.settings.status.min_items} texts or ${work.network.settings.status.min_words} words, a location is not judged as a whole.`,
              `Keine Rangliste: Innerhalb einer Gruppe gilt das Alphabet. Unter ${work.network.settings.status.min_items} Texten oder ${work.network.settings.status.min_words} Wörtern wird ein Standort nicht als Ganzes beurteilt.`,
            )}
          </p>
        </Side>
      </div>
    </div>
  );
}

export function FilterChip({
  name,
  value,
  onClear,
}: {
  name: string;
  value: string;
  onClear: () => void;
}) {
  const { t } = useT();
  return (
    <span className="filter-chip">
      <span>{name}</span>
      <span>{t("is", "ist")}</span>
      <b>{value}</b>
      <button
        type="button"
        aria-label={t(`Remove the filter ${name}`, `Filter ${name} entfernen`)}
        onClick={onClear}
      >
        <X aria-hidden="true" />
      </button>
    </span>
  );
}

function PlaceRow({ v, data }: { v: LocationView; data: OverviewData }) {
  const { t, lang } = data;
  const open = v.cases.filter(isOpen);
  const worst = open.some((c) => c.severity === "error") ? "error" : "warning";
  const last = v.items.reduce((a, i) => (i.date > a ? i.date : a), "");
  return (
    <li>
      <a className="row" href={`#${v.place.id}`}>
        {open.length ? <SeverityIcon severity={worst} /> : <span className="bars none">-</span>}
        <StatusIcon group={groupOf(v)} />
        <span className="row-name">{v.place.name}</span>
        <span className="row-says">{verdict(v, t)}</span>
        <span className="row-chips">
          {topKinds(v, t).map(([k, name, n]) => (
            <Chip key={k} kind={k}>
              {name}
              {n > 1 && <b>{n}</b>}
            </Chip>
          ))}
        </span>
        <span className="row-amount">
          {v.items.length
            ? plural(v.items.length, t("text", "Text"), t("texts", "Texte"))
            : t("no texts", "keine Texte")}
        </span>
        <span className="row-date">{last && day(last, lang)}</span>
      </a>
    </li>
  );
}

/** The kinds of rules with open points, the most frequent first. */
export function topKinds(v: LocationView, t: T, most = 3): [Kind, string, number][] {
  const n = new Map<Kind, number>();
  for (const c of v.cases.filter(isOpen)) {
    const k = c.rule_type as Kind;
    n.set(k, (n.get(k) ?? 0) + 1);
  }
  return [...n]
    .sort((a, b) => b[1] - a[1])
    .slice(0, most)
    .map(([k, count]) => [k, t(...KINDS[k].name), count]);
}

function Begin({ data, title }: { data: OverviewData; title: string }) {
  const { t, work } = data;
  const rules = ruleCount(work.network);
  const steps: [string, string, number, string, typeof MapPin][] = [
    [
      "/rules",
      t("Rules", "Regeln"),
      rules,
      t("What must every location stick to?", "Woran muss sich jeder Standort halten?"),
      ListChecks,
    ],
    [
      "/locations",
      t("Locations", "Standorte"),
      work.network.locations.length,
      t(
        "Type them in or paste them from a spreadsheet.",
        "Eintippen oder aus einer Tabelle einfügen.",
      ),
      MapPin,
    ],
    [
      "/texts",
      t("Texts", "Texte"),
      work.texts.length,
      t(
        "Paste what they published, or open a CSV file.",
        "Einfügen, was sie veröffentlicht haben, oder eine CSV-Datei öffnen.",
      ),
      KIND_ICONS.required_text,
    ],
  ];
  const next = steps.find((s) => !s[2]);
  return (
    <div className="page">
      <PageHead icon={LayoutList} title={title} />
      <div className="page-main">
        <Empty icon={LayoutList} title={t("Nothing was checked yet", "Noch wurde nichts geprüft")}>
          <p>
            {t(
              "Here you will see which location has to fix what. Three steps are needed.",
              "Hier sehen Sie, welcher Standort was ändern muss. Dafür braucht es drei Schritte.",
            )}
          </p>
          <ol className="steps">
            {steps.map(([href, name, n, what, Icon]) => (
              <li key={href}>
                <Link href={href}>
                  <StatusIcon group={n ? "clear" : "nothing"} />
                  <Icon aria-hidden="true" />
                  <span>
                    <b>{name}</b>
                    <span>{what}</span>
                  </span>
                  <small>
                    {n ? t(`${n} added`, `${n} vorhanden`) : t("none yet", "noch keine")}
                  </small>
                </Link>
              </li>
            ))}
          </ol>
          <div className="actions">
            {next && (
              <Link className="btn primary" href={next[0]}>
                <span>
                  {next[0] === "/rules"
                    ? t("Start with the rules", "Mit den Regeln beginnen")
                    : t(`Add ${next[1].toLowerCase()}`, `${next[1]} hinzufügen`)}
                </span>
              </Link>
            )}
            <ExampleButton />
          </div>
        </Empty>
      </div>
    </div>
  );
}
