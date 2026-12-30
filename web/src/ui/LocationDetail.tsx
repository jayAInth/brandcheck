"use client";
import {
  AtSign,
  Ban,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  CircleSlash,
  Ellipsis,
  ExternalLink,
  FileText,
  ArrowLeftRight,
  MapPin,
  MessageSquareWarning,
  Phone,
  ThumbsUp,
  Undo2,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { changesFor } from "@/engine/local";
import { draftMessage } from "@/engine/message";
import { type Action, actionsFor, type Case, type LocationView } from "@/engine/network";
import type { Item as Text, Lang } from "@/engine/types";
import { checkText, groupOf, isOpen, repaired, safeRewrite, type Shown } from "@/setup/results";
import { useT } from "@/setup/store";
import { channelName, describe, plural, type T } from "@/setup/words";
import { Change, familyOf, Marked, useSays } from "./findings";
import { channelIcon } from "./icons";
import {
  Button,
  Chip,
  IconButton,
  Item,
  Menu,
  Modal,
  PageHead,
  PillTabs,
  SeverityIcon,
  StatusIcon,
  useMedia,
} from "./kit";
import { topKinds } from "./OverviewPage";
import { Copy, day, Field, month } from "./parts";
import { decide, type OverviewData, takeBack, verdict } from "./useOverview";

export const stateName = (c: Case, t: T) =>
  c.status.needsConfirmation && c.status.state === "open"
    ? t("To confirm", "Zu bestätigen")
    : {
        open: t("Open", "Offen"),
        accepted: t("Accepted", "Angenommen"),
        disputed: t("Disputed", "Widersprochen"),
        fixed: t("Fixed", "Geändert"),
        waived: t("Put aside", "Zurückgestellt"),
        withdrawn: t("Not a problem", "Kein Problem"),
      }[c.status.state];

const ACTION_ICONS = {
  confirm: Check,
  accept: ThumbsUp,
  dispute: MessageSquareWarning,
  fix: Check,
  withdraw: CircleSlash,
} as const;
type Known = keyof typeof ACTION_ICONS;

function Decide({ c, today }: { c: Case; today: string }) {
  const { t } = useT();
  const [asking, setAsking] = useState<Known | null>(null);
  const [reason, setReason] = useState("");
  const names: Record<Known, string> = {
    confirm: t("Yes, this breaks the rule", "Ja, das verstößt gegen die Regel"),
    accept: t("Accept", "Annehmen"),
    dispute: t("Dispute", "Widersprechen"),
    fix: t("Fixed", "Geändert"),
    withdraw: t("Not a problem", "Kein Problem"),
  };
  const hints: Partial<Record<Known, string>> = {
    accept: t("the location agrees", "der Standort stimmt zu"),
    dispute: t("it sees it differently", "er sieht es anders"),
    fix: t("the text was changed", "der Text wurde korrigiert"),
  };
  const act = (action: Action, why = "") => {
    decide(c.key, action, today, "website", why);
    setAsking(null);
    setReason("");
  };
  const choose = (a: Known) => (a === "dispute" || a === "withdraw" ? setAsking(a) : act(a));
  const decided = c.status.history.length > 1;
  const last = c.status.history.at(-1);
  const options = actionsFor(c.status).filter((a): a is Known => a in names);
  // One or two answers are at hand, the others are in the menu.
  const quick: Known[] = options
    .filter((a) => a === "confirm" || a === "fix" || a === "accept")
    .reverse();
  if (options.includes("confirm")) quick.push("withdraw");
  const rest = options.filter((a) => !quick.includes(a));
  return (
    <div className="decide">
      {decided && last?.reason && (
        <p className="quiet">
          {stateName(c, t)}: {last.reason}
        </p>
      )}
      {quick.map((a) => (
        <Button key={a} icon={ACTION_ICONS[a]} onClick={() => choose(a)}>
          {names[a]}
        </Button>
      ))}
      {decided && (
        <Button icon={Undo2} look="plain" onClick={() => takeBack(c.key)}>
          {t("Take back", "Zurücknehmen")}
        </Button>
      )}
      {rest.length > 0 && (
        <Menu
          wide
          trigger={
            <button
              type="button"
              className="icon-btn plain"
              aria-label={t("More answers", "Weitere Antworten")}
              title={t("More answers", "Weitere Antworten")}
            >
              <Ellipsis aria-hidden="true" />
            </button>
          }
        >
          {rest.map((a) => (
            <Item key={a} icon={ACTION_ICONS[a]} hint={hints[a]} onSelect={() => choose(a)}>
              {names[a]}
            </Item>
          ))}
        </Menu>
      )}
      <Modal
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={asking ? names[asking] : ""}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (asking) act(asking, reason.trim());
          }}
        >
          <Field label={t("Reason (optional)", "Begründung (optional)")}>
            {(aria) => (
              <input
                {...aria}
                autoFocus
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            )}
          </Field>
          <div className="actions end">
            <Button onClick={() => setAsking(null)}>{t("Cancel", "Abbrechen")}</Button>
            <Button type="submit" look="primary">
              {t("Save", "Speichern")}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function TextHead({ item, data }: { item: Text; data: { isExample: boolean } }) {
  const { t, lang } = useT();
  const Icon = channelIcon(item.channel);
  return (
    <>
      <h3>
        <Icon aria-hidden="true" />
        {channelName(item.channel, t)}, {day(item.date, lang)}
      </h3>
      {!data.isExample && /^https?:\/\//i.test(item.url) ? (
        <a href={item.url} rel="noreferrer noopener" target="_blank" className="quiet">
          {t("Open the page", "Seite öffnen")} <ExternalLink aria-hidden="true" />
        </a>
      ) : (
        item.url && <span className="quiet url">{item.url}</span>
      )}
    </>
  );
}

function OneText({ item, view, data }: { item: Text; view: LocationView; data: OverviewData }) {
  const { t, lang, work, today } = data;
  const says = useSays();
  const cases = view.cases.filter((c) => c.item === item.id) as (Case & Shown)[];
  const check = (text: string) =>
    checkText(text, item.lang, item.date, item.channel, view.place, work.network);
  const useful = cases.filter(
    (c) => c.status.state !== "withdrawn" && c.status.state !== "disputed",
  );
  const better = repaired(
    item.text,
    useful.map((c) => ({ ...c, rewrite: null })),
  );
  return (
    <article className="doc">
      <header>
        <TextHead item={item} data={data} />
        {better.fixes > 0 && (
          <Copy
            look="plain"
            text={better.text}
            label={t("Copy the corrected text", "Korrigierten Text kopieren")}
          />
        )}
      </header>
      <Marked text={item.text} lang={item.lang} findings={cases} />
      <ol className="findings">
        {cases.map((c, i) => {
          const rewrite = safeRewrite(item.text, c, check);
          const done = !isOpen(c);
          return (
            <li key={c.key} className={`finding ${familyOf(c)}${done ? " done" : ""}`}>
              <span className="number">{i + 1}</span>
              <div>
                <p className="says">
                  <SeverityIcon severity={c.severity} />
                  {says.message(c)}
                </p>
                <Change f={c} rewrite={rewrite} />
                {rewrite && !c.fix && (
                  <p className="quiet">
                    {t(
                      "Wording from the AI service, read it before you use it.",
                      "Fassung vom KI-Dienst, bitte vorher lesen.",
                    )}
                  </p>
                )}
                <p className="quiet">
                  {t("Your rule:", "Ihre Regel:")} {says.rule(c, work.network, view.place)}
                </p>
                <Decide c={c} today={today} />
              </div>
              <div className="finding-side">
                <span className={`state ${c.status.state}`}>{stateName(c, t)}</span>
                {c.status.answerBy && (
                  <span className={c.status.overdue ? "due over" : "due"}>
                    <CalendarClock aria-hidden="true" />
                    {day(c.status.answerBy, lang)}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </article>
  );
}

function Message({ view, data }: { view: LocationView; data: OverviewData }) {
  const { t, work, overview } = data;
  const [lang, setLang] = useState<Lang>(view.place.lang);
  const draft = draftMessage(view, overview.period, work.network, lang);
  const [edited, setEdited] = useState<{ of: string; text: string } | null>(null);
  // A decision changes the draft. What somebody typed for the old one no longer fits.
  const text = edited?.of === draft ? edited.text : draft;
  return (
    <section className="message">
      <p className="quiet">
        {t(
          "A draft with all open points. Nothing is sent from here: read it, change it, copy it.",
          "Ein Entwurf mit allen offenen Punkten. Von hier wird nichts verschickt: lesen, ändern, kopieren.",
        )}
        {view.toConfirm > 0 &&
          t(
            " Points you have not confirmed are left out.",
            " Punkte, die Sie noch nicht bestätigt haben, fehlen darin.",
          )}
      </p>
      <div className="message-tools">
        <Field label={t("Language of the message", "Sprache der Nachricht")}>
          {(aria) => (
            <select {...aria} value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
              <option value="de">{t("German", "Deutsch")}</option>
              <option value="en">{t("English", "Englisch")}</option>
            </select>
          )}
        </Field>
        <Copy look="primary" text={text} label={t("Copy message", "Nachricht kopieren")} />
      </div>
      <textarea
        rows={20}
        lang={lang}
        aria-label={t("Draft message", "Entwurf der Nachricht")}
        value={text}
        onChange={(e) => setEdited({ of: draft, text: e.target.value })}
      />
    </section>
  );
}

type Tab = "findings" | "texts" | "message";

export function LocationDetail({
  view,
  data,
  order,
}: {
  view: LocationView;
  data: OverviewData;
  order: LocationView[];
}) {
  const { t } = data;
  const heading = useRef<HTMLHeadingElement>(null);
  const [tab, setTab] = useState<Tab>("findings");
  const wide = useMedia("(min-width: 1100px)");
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  const { place } = view;
  const withFindings = view.items.filter((i) => view.cases.some((c) => c.item === i.id));
  const clean = view.items.filter((i) => !withFindings.includes(i));
  const at = order.indexOf(view);
  const step = (by: number) => {
    window.location.hash = order[at + by]!.place.id;
  };
  const properties = <Properties view={view} data={data} />;
  return (
    <div className="page">
      <PageHead
        icon={MapPin}
        parent={{ href: "#", name: t("Overview", "Übersicht") }}
        title={place.name}
      >
        <span className="position">
          {at + 1} <span>/ {order.length}</span>
        </span>
        <IconButton
          icon={ChevronUp}
          look="line"
          label={t("Previous location", "Voriger Standort")}
          disabled={at === 0}
          onClick={() => step(-1)}
        />
        <IconButton
          icon={ChevronDown}
          look="line"
          label={t("Next location", "Nächster Standort")}
          disabled={at === order.length - 1}
          onClick={() => step(1)}
        />
      </PageHead>
      <div className="desk">
        <div className="page-main" tabIndex={-1}>
          <div className="detail">
            <h2 ref={heading} tabIndex={-1}>
              {place.name}
            </h2>
            <p className="lead">{verdict(view, t)}</p>
            {!wide && (
              <details className="properties inline">
                <summary>{t("Properties", "Eigenschaften")}</summary>
                {properties}
              </details>
            )}
            {view.status === "nothing_checked" && (
              <p>
                {t(
                  "There are no texts from this location here. That says nothing about it, neither good nor bad.",
                  "Von diesem Standort gibt es hier keine Texte. Das sagt nichts über ihn, weder Gutes noch Schlechtes.",
                )}
              </p>
            )}
            {view.status === "not_enough_data" && (
              <p>
                {t(
                  "Too little for a judgement about the location as a whole. Single points still count.",
                  "Zu wenig für ein Urteil über den ganzen Standort. Einzelne Punkte zählen trotzdem.",
                )}
              </p>
            )}
            {view.items.length > 0 && (
              <PillTabs<Tab>
                label={t("Show", "Zeigen")}
                value={tab}
                onChange={setTab}
                options={[
                  ["findings", t("Findings", "Befunde"), view.cases.length],
                  ["texts", t("Texts without a finding", "Texte ohne Befund"), clean.length],
                  ["message", t("Message", "Nachricht")],
                ]}
              />
            )}
            {tab === "findings" &&
              withFindings.map((i) => <OneText key={i.id} item={i} view={view} data={data} />)}
            {tab === "findings" && view.items.length > 0 && !withFindings.length && (
              <p className="quiet">
                {t(
                  "Nothing was found in the texts of this location.",
                  "In den Texten dieses Standorts wurde nichts gefunden.",
                )}
              </p>
            )}
            {tab === "texts" &&
              clean.map((i) => (
                <article key={i.id} className="doc">
                  <header>
                    <TextHead item={i} data={data} />
                  </header>
                  <Marked text={i.text} lang={i.lang} findings={[]} />
                </article>
              ))}
            {tab === "message" && <Message view={view} data={data} />}
          </div>
        </div>
        {wide && (
          <aside className="side-panel properties" aria-label={t("Properties", "Eigenschaften")}>
            <div className="side-body" tabIndex={-1}>
              <h3>{t("Properties", "Eigenschaften")}</h3>
              {properties}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

const Property = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => (
  <li>
    {icon}
    <span>{children}</span>
  </li>
);

function Properties({ view, data }: { view: LocationView; data: OverviewData }) {
  const { t, lang, work, overview } = data;
  const { place, share } = view;
  const exceptions = changesFor(place, work.network).flatMap((c) => c.adjust);
  const due = view.cases
    .filter(isOpen)
    .flatMap((c) => c.status.answerBy ?? [])
    .sort()[0];
  const trends = {
    fewer: t("clearly fewer than before", "deutlich weniger als davor"),
    more: t("clearly more than before", "deutlich mehr als davor"),
    no_clear_change: t("no clear change", "keine klare Veränderung"),
    not_enough_data: t("too little to compare", "zu wenig für einen Vergleich"),
    no_earlier_run: "",
  };
  const kinds = topKinds(view, t, 9);
  return (
    <>
      <ul className="props">
        <Property icon={<StatusIcon group={groupOf(view)} />}>{verdict(view, t)}</Property>
        {due && (
          <Property icon={<CalendarClock aria-hidden="true" />}>
            {t("Answer by", "Antwort bis")} {day(due, lang)}
          </Property>
        )}
        <Property icon={<FileText aria-hidden="true" />}>
          {view.items.length
            ? `${plural(view.items.length, t("text", "Text"), t("texts", "Texte"))}, ${plural(view.words, t("word", "Wort"), t("words", "Wörter"))}`
            : t("no texts", "keine Texte")}
        </Property>
        {share && share.hits > 0 && (
          <Property icon={<Ban aria-hidden="true" />}>
            {t(
              `Rules broken in ${share.hits} of ${plural(share.total, "text", "texts")}`,
              `Regeln verletzt in ${share.hits} von ${plural(share.total, "Text", "Texten")}`,
            )}
            {view.toConfirm > 0 && (
              <small>
                {t("not counting what is still to confirm", "ohne das, was noch zu bestätigen ist")}
              </small>
            )}
          </Property>
        )}
        {overview.earlier && view.trend !== "no_earlier_run" && (
          <Property icon={<ArrowLeftRight aria-hidden="true" />}>
            {t("Compared with", "Verglichen mit")} {month(overview.earlier, lang)}:{" "}
            {trends[view.trend]}
          </Property>
        )}
      </ul>
      {kinds.length > 0 && (
        <>
          <h3>{t("What it is about", "Worum es geht")}</h3>
          <p className="chips">
            {kinds.map(([k, name, n]) => (
              <Chip key={k} kind={k}>
                {name}
                {n > 1 && <b>{n}</b>}
              </Chip>
            ))}
          </p>
        </>
      )}
      {view.silentChannels.length > 0 && (
        <>
          <h3>{t("Nothing was added from", "Es fehlen Texte aus")}</h3>
          <p className="chips">
            {view.silentChannels.map((c) => (
              <Chip key={c}>{channelName(c, t)}</Chip>
            ))}
          </p>
        </>
      )}
      {(place.street || place.phones.length > 0 || place.emails.length > 0) && (
        <>
          <h3>{t("Location record", "Standortverzeichnis")}</h3>
          <ul className="props">
            {place.street && (
              <Property icon={<MapPin aria-hidden="true" />}>
                {place.street}, {place.postcode} {place.city}
              </Property>
            )}
            {place.phones.map((p) => (
              <Property key={p} icon={<Phone aria-hidden="true" />}>
                {p}
              </Property>
            ))}
            {place.emails.map((p) => (
              <Property key={p} icon={<AtSign aria-hidden="true" />}>
                {p}
              </Property>
            ))}
          </ul>
        </>
      )}
      {exceptions.length > 0 && <h3>{t("Exceptions", "Ausnahmen")}</h3>}
      {exceptions.map((e) => {
        const rule = work.network.brand.rules.find((r) => r.id === e.rule);
        return (
          <p key={e.rule} className="exception">
            {rule && describe(rule, work.network, t)}
            {e.until && ` (${t("until", "bis")} ${day(e.until, lang)})`}. {e.reason}{" "}
            {t("Approved by", "Freigegeben von")} {e.approved_by}.
          </p>
        );
      })}
    </>
  );
}
