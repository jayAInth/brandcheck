"use client";
import {
  Calendar,
  FilePlus2,
  FileText,
  FileUp,
  ListFilter,
  MapPin,
  MessageCircle,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { Case } from "@/engine/network";
import type { Item as Text } from "@/engine/types";
import { type Group, isOpen, ruleCount } from "@/setup/results";
import { change } from "@/setup/store";
import { channelName } from "@/setup/words";
import { dropTexts } from "@/setup/work";
import { FindingItem, Marked } from "./findings";
import { channelIcon } from "./icons";
import {
  Button,
  Choice,
  Confirm,
  Empty,
  IconButton,
  Menu,
  PageHead,
  PillTabs,
  Side,
  Skeleton,
  StatusIcon,
  SubMenu,
} from "./kit";
import { TextHead } from "./LocationDetail";
import { SearchField } from "./LocationsPage";
import { FilterChip } from "./OverviewPage";
import { day, month as monthName } from "./parts";
import { ExampleButton } from "./Shell";
import { setHash, useHash, useUi } from "./ui";
import { useOverview } from "./useOverview";

const PAGE = 200;
type State = "all" | "open" | "none";

export function TextsPage() {
  const data = useOverview();
  const { t, lang, work, ready } = data;
  const ui = useUi();
  const id = useHash();
  const [q, setQ] = useState("");
  const [place, setPlace] = useState("");
  const [channel, setChannel] = useState("");
  const [state, setState] = useState<State>("all");
  const [most, setMost] = useState(PAGE);
  const title = t("Texts", "Texte");
  if (!ready) return <Skeleton icon={FileText} title={title} />;
  const { texts, network } = work;
  const rules = ruleCount(network) > 0;
  const places = new Map(network.locations.map((p) => [p.id, p]));
  const cases = new Map<string, Case[]>();
  for (const c of data.overview.views.flatMap((v) => v.cases)) {
    cases.set(c.item, [...(cases.get(c.item) ?? []), c]);
  }
  const openIn = (x: Text) => (cases.get(x.id) ?? []).filter(isOpen);
  const groupOfText = (x: Text): Group => {
    if (!rules) return "nothing";
    const found = openIn(x);
    if (!found.length) return "clear";
    return found.some((c) => c.severity === "error" && !c.status.needsConfirmation)
      ? "fix"
      : "look";
  };
  const needle = q.trim().toLowerCase();
  const inState = (x: Text, s: State) => s === "all" || (s === "open") === openIn(x).length > 0;
  const matching = texts.filter(
    (x) =>
      (!place || x.location === place) &&
      (!channel || x.channel === channel) &&
      (!data.month || x.date.startsWith(data.month)) &&
      (!needle || x.text.toLowerCase().includes(needle)),
  );
  const shown = matching
    .filter((x) => inState(x, state))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const visible = shown.slice(0, most);
  const months = [...new Set(visible.map((x) => x.date.slice(0, 7)))];
  const open = texts.find((x) => x.id === id);
  const remove = (x: Text) => {
    setHash("");
    change(
      (w) => dropTexts(w, (y) => y.id === x.id),
      t("The text was removed.", "Der Text wurde entfernt."),
    );
  };
  return (
    <div className="page">
      <PageHead
        icon={FileText}
        title={title}
        tabs={
          texts.length > 0 &&
          rules && (
            <PillTabs<State>
              label={t("Show", "Zeigen")}
              value={state}
              onChange={setState}
              options={[
                ["all", t("All", "Alle"), matching.length],
                [
                  "open",
                  t("Something open", "Etwas offen"),
                  matching.filter((x) => inState(x, "open")).length,
                ],
                [
                  "none",
                  t("Nothing open", "Nichts offen"),
                  matching.filter((x) => inState(x, "none")).length,
                ],
              ]}
            />
          )
        }
      >
        <Button icon={FileUp} onClick={() => ui.openDialog("texts")}>
          {t("Import", "Importieren")}
        </Button>
        <Button look="primary" icon={FilePlus2} onClick={() => ui.openDialog("text")}>
          {t("New text", "Neuer Text")}
        </Button>
      </PageHead>
      {texts.length > 0 && (
        <div className="toolbar">
          <SearchField value={q} onChange={setQ} label={t("Find words", "Wörter finden")} />
          <Menu
            trigger={
              <Button look="plain" icon={ListFilter}>
                {t("Filter", "Filter")}
              </Button>
            }
          >
            <SubMenu icon={MapPin} label={t("Location", "Standort")}>
              <Choice
                value={place}
                onChange={setPlace}
                options={[
                  ["", t("All locations", "Alle Standorte")],
                  ...network.locations.map((p) => [p.id, p.name] as [string, string]),
                ]}
              />
            </SubMenu>
            <SubMenu icon={MessageCircle} label={t("Where it appeared", "Wo er erschien")}>
              <Choice
                value={channel}
                onChange={setChannel}
                options={[
                  ["", t("Everywhere", "Überall")],
                  ...[...new Set(texts.map((x) => x.channel))].map(
                    (c) => [c, channelName(c, t)] as [string, string],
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
                    ...data.months.map((m) => [m, monthName(m, lang)] as [string, string]),
                  ]}
                />
              </SubMenu>
            )}
          </Menu>
          {place && (
            <FilterChip
              name={t("Location", "Standort")}
              value={places.get(place)?.name ?? ""}
              onClear={() => setPlace("")}
            />
          )}
          {channel && (
            <FilterChip
              name={t("Where", "Wo")}
              value={channelName(channel, t)}
              onClear={() => setChannel("")}
            />
          )}
          {data.month && (
            <FilterChip
              name={t("Month", "Monat")}
              value={monthName(data.month, lang)}
              onClear={() => data.setMonth("")}
            />
          )}
          <p className="toolbar-says">
            {rules ? (
              <Link href="/overview">{t("See what to fix", "Ansehen, was zu ändern ist")}</Link>
            ) : (
              <Link href="/rules">{t("Add rules", "Regeln hinzufügen")}</Link>
            )}
          </p>
        </div>
      )}
      <div className="desk">
        <div className="page-main" tabIndex={-1}>
          {!texts.length && (
            <Empty icon={FileText} title={t("No texts yet", "Noch keine Texte")}>
              <p>
                {t(
                  "Add what your locations published: posts, pages, offers, newsletters.",
                  "Fügen Sie hinzu, was Ihre Standorte veröffentlicht haben: Beiträge, Seiten, Angebote, Newsletter.",
                )}
              </p>
              <div className="actions">
                <Button icon={FileUp} onClick={() => ui.openDialog("texts")}>
                  {t("Open a file or spreadsheet", "Datei oder Tabelle öffnen")}
                </Button>
                <ExampleButton />
              </div>
            </Empty>
          )}
          {months.map((m) => (
            <section key={m} className="group" aria-label={monthName(m, lang)}>
              <h2 className="group-head">
                {monthName(m, lang)} <span>{shown.filter((x) => x.date.startsWith(m)).length}</span>
              </h2>
              <ul>
                {visible
                  .filter((x) => x.date.startsWith(m))
                  .map((x) => {
                    const Icon = channelIcon(x.channel);
                    const n = openIn(x).length;
                    return (
                      <li key={x.id}>
                        <a
                          className="row"
                          href={`#${x.id}`}
                          aria-current={x.id === id ? "true" : undefined}
                        >
                          <StatusIcon group={groupOfText(x)} />
                          <span className="row-text" lang={x.lang}>
                            {x.text}
                          </span>
                          {n > 0 && (
                            <span className="chip count-chip">{t(`${n} open`, `${n} offen`)}</span>
                          )}
                          <span className="row-place">{places.get(x.location)?.name}</span>
                          <span className="row-channel">
                            <span className="chip">
                              <Icon aria-hidden="true" />
                              {channelName(x.channel, t)}
                            </span>
                          </span>
                          <span className="row-date">{day(x.date, lang)}</span>
                        </a>
                      </li>
                    );
                  })}
              </ul>
            </section>
          ))}
          {texts.length > 0 && !shown.length && (
            <Empty icon={ListFilter} title={t("Nothing matches", "Nichts passt")}>
              <Button
                onClick={() => {
                  setQ("");
                  setPlace("");
                  setChannel("");
                  setState("all");
                  data.setMonth("");
                }}
              >
                {t("Clear the filters", "Filter entfernen")}
              </Button>
            </Empty>
          )}
          {shown.length > most && (
            <p className="more-rows">
              <Button onClick={() => setMost(most + PAGE)}>
                {t(
                  `Show more (${shown.length - most} left)`,
                  `Mehr zeigen (noch ${shown.length - most})`,
                )}
              </Button>
            </p>
          )}
          {texts.length > 1 && (
            <p className="more-rows">
              <Confirm
                trigger={
                  <Button look="plain" icon={Trash2}>
                    {t("Remove all texts", "Alle Texte entfernen")}
                  </Button>
                }
                title={t("Remove all texts?", "Alle Texte entfernen?")}
                text={t(
                  `${texts.length} texts and what you decided about them go away. Rules and locations stay.`,
                  `${texts.length} Texte und Ihre Entscheidungen dazu verschwinden. Regeln und Standorte bleiben.`,
                )}
                action={t("Remove", "Entfernen")}
                onConfirm={() =>
                  change(
                    (w) => dropTexts(w, () => true),
                    t(
                      `${texts.length} texts were removed.`,
                      `${texts.length} Texte wurden entfernt.`,
                    ),
                  )
                }
              />
            </p>
          )}
        </div>
        <Side
          title={open ? (places.get(open.location)?.name ?? "") : ""}
          open={open !== undefined}
          onClose={() => setHash("")}
          actions={
            open && (
              <IconButton
                icon={Trash2}
                label={t("Remove this text", "Diesen Text entfernen")}
                onClick={() => remove(open)}
              />
            )
          }
        >
          {open && (
            <article className="doc">
              <header>
                <TextHead item={open} data={data} />
              </header>
              <Marked text={open.text} lang={open.lang} findings={cases.get(open.id) ?? []} />
              {!rules && (
                <p className="quiet">
                  {t("There are no rules yet.", "Es gibt noch keine Regeln.")}
                </p>
              )}
              {rules && !cases.has(open.id) && (
                <p className="quiet">{t("Nothing was found.", "Es wurde nichts gefunden.")}</p>
              )}
              <ol className="findings">
                {(cases.get(open.id) ?? []).map((c, i) => (
                  <FindingItem
                    key={c.key}
                    f={c}
                    number={i + 1}
                    network={network}
                    place={places.get(open.location)}
                  />
                ))}
              </ol>
              {cases.has(open.id) && (
                <Link className="btn line" href={`/overview#${open.location}`}>
                  <span>{t("Decide at the location", "Beim Standort entscheiden")}</span>
                </Link>
              )}
            </article>
          )}
        </Side>
      </div>
    </div>
  );
}
