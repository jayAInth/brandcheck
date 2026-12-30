"use client";
import { FlaskConical, ListChecks, Plus, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { active, detectLanguage } from "@/engine/matcher";
import type { Network, Rule, Severity } from "@/engine/types";
import { useLive } from "@/lib/live/use-live";
import type { DraftAnswer } from "@/server/draft";
import { MAX_GUIDE } from "@/setup/limits";
import { checkText, draftRules } from "@/setup/results";
import { type Draft, draftOf, dropRule, isOwn, newDraft, putRule, template } from "@/setup/rules";
import { change, useStore } from "@/setup/store";
import { type AnyRule, describe, type Kind, KINDS, plural, SEVERITY } from "@/setup/words";
import { blankLocation, freeId, rename, ruleIds, setNetwork } from "@/setup/work";
import { FindingItem, Marked } from "./findings";
import { KIND_ICONS } from "./icons";
import {
  Button,
  Chip,
  Empty,
  IconButton,
  Item,
  KindIcon,
  Menu,
  MenuLine,
  PageHead,
  SeverityIcon,
  Side,
  Skeleton,
  useMedia,
} from "./kit";
import { failure, Field, PrivacyLink, Progress, Runs } from "./parts";
import { RuleForm } from "./RuleForm";
import { ExampleButton } from "./Shell";
import { setHash, useHash } from "./ui";

type Trying = { rule: AnyRule; offers: Network["offers"] } | null;
const GUIDE = "add:guide";

export function RulesPage() {
  const { t, lang, work, ready, isExample } = useStore();
  const id = useHash();
  const beside = useMedia("(min-width: 1100px)");
  const [trying, setTrying] = useState<Trying>(null);
  const [test, setTest] = useState<boolean | null>(null);
  const n = work.network;
  const title = t("Rules", "Regeln");
  const all: AnyRule[] = [...n.brand.rules, ...n.rules];
  const kind = Object.keys(KINDS).find((k) => id === `add:${k}`) as Kind | undefined;
  // There is one list of offers and one list of locations, so one rule for each.
  const there = kind && n.rules.find((r) => r.type === kind && kind !== "required_details");
  const chosen = there ?? all.find((r) => r.id === id);
  // The form keeps what somebody types, so it starts from one draft for as long as it is open.
  const draft = useMemo<Draft | null>(
    () => (chosen ? draftOf(chosen, t) : kind ? newDraft(kind, t) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, ready],
  );
  if (!ready) return <Skeleton icon={ListChecks} title={title} />;
  const back = () => {
    setHash("");
    setTrying(null);
  };
  const empty = !all.length;
  const drafts = draftRules(n);
  const applied: AnyRule[] = [...n.brand.rules.filter(active), ...n.rules];
  const showTest = test ?? beside;
  const open = draft !== null || id === GUIDE || showTest;
  const remove = (r: AnyRule) => {
    if (id) back();
    change(
      (w) => setNetwork(w, dropRule(w.network, r.id)),
      t("The rule was removed.", "Die Regel wurde entfernt."),
    );
  };
  return (
    <div className="page">
      <PageHead icon={ListChecks} title={title}>
        <IconButton
          icon={FlaskConical}
          label={t("Try your rules", "Regeln ausprobieren")}
          aria-pressed={showTest}
          onClick={() => setTest(!showTest)}
        />
        <Button icon={Sparkles} onClick={() => setHash(GUIDE)}>
          {t("From a guide", "Aus Leitfaden")}
        </Button>
        <Menu
          align="end"
          wide
          trigger={
            <Button look="primary" icon={Plus}>
              {t("New rule", "Neue Regel")}
            </Button>
          }
        >
          {(Object.keys(KINDS) as Kind[]).map((k) => (
            <Item
              key={k}
              icon={KIND_ICONS[k]}
              hint={t(...KINDS[k].hint)}
              onSelect={() => setHash(`add:${k}`)}
            >
              {t(...KINDS[k].name)}
            </Item>
          ))}
          <MenuLine />
          <Item icon={Sparkles} onSelect={() => setHash(GUIDE)}>
            {t("Draft rules from a brand guide", "Regeln aus einem Leitfaden entwerfen")}
          </Item>
        </Menu>
      </PageHead>
      {!empty && (!isExample || !n.locations.length) && (
        <div className="toolbar">
          {!isExample && <CompanyName />}
          <p className="toolbar-says">
            {!n.locations.length && (
              <Link href="/locations">{t("Next: locations", "Weiter: Standorte")}</Link>
            )}
          </p>
        </div>
      )}
      <div className="desk">
        <div className="page-main" tabIndex={-1}>
          {empty && (
            <Empty icon={ListChecks} title={t("No rules yet", "Noch keine Regeln")}>
              <p>
                {t(
                  "Start with one rule, for example a word you never want to read. Or take a few common ones and change them.",
                  "Beginnen Sie mit einer Regel, zum Beispiel einem Wort, das Sie nie lesen wollen. Oder übernehmen Sie ein paar übliche und passen Sie sie an.",
                )}
              </p>
              <CompanyName />
              <div className="actions">
                <Button
                  look="primary"
                  onClick={() => change((w) => ({ ...w, network: template(w.network, t, lang) }))}
                >
                  {t("Start with five common rules", "Mit fünf üblichen Regeln beginnen")}
                </Button>
                <ExampleButton />
              </div>
              <ul className="kinds">
                {(Object.keys(KINDS) as Kind[]).map((k) => (
                  <li key={k}>
                    <button type="button" onClick={() => setHash(`add:${k}`)}>
                      <KindIcon kind={k} />
                      <b>{t(...KINDS[k].name)}</b>
                      <span>{t(...KINDS[k].hint)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Empty>
          )}
          {drafts.length > 0 && <Drafts drafts={drafts} onRemove={remove} />}
          {(["error", "warning", "info"] as Severity[]).map((s) => {
            const mine = applied.filter((r) => r.severity === s);
            if (!mine.length) return null;
            return (
              <section key={s} className="group rule-list" aria-label={t(...SEVERITY[s])}>
                <h2 className="group-head">
                  <SeverityIcon severity={s} />
                  {t(...SEVERITY[s])} <span>{mine.length}</span>
                </h2>
                <ul>
                  {mine.map((r) => (
                    <li key={r.id}>
                      <a
                        className="row"
                        href={`#${r.id}`}
                        aria-current={r.id === chosen?.id ? "true" : undefined}
                      >
                        <KindIcon kind={r.type} />
                        <span className="row-name">{t(...KINDS[r.type].name)}</span>
                        <span className="row-says">{describe(r, n, t)}</span>
                        <span className="row-chips">
                          {"adjustable" in r && r.adjustable && (
                            <Chip>{t("exceptions allowed", "Ausnahmen möglich")}</Chip>
                          )}
                          {"lang" in r && r.lang.length === 1 && r.type !== "address" && (
                            <Chip>
                              {r.lang[0] === "de"
                                ? t("German", "Deutsch")
                                : t("English", "Englisch")}
                            </Chip>
                          )}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        <Side
          title={
            draft
              ? t(...KINDS[draft.kind].name)
              : id === GUIDE
                ? t("Draft rules from a brand guide", "Regeln aus einem Leitfaden entwerfen")
                : t("Try your rules", "Regeln ausprobieren")
          }
          open={open}
          onClose={() => (id ? back() : setTest(false))}
          actions={
            chosen && (
              <IconButton
                icon={Trash2}
                label={t("Remove this rule", "Diese Regel entfernen")}
                onClick={() => remove(chosen)}
              />
            )
          }
        >
          {draft && (
            <RuleForm
              key={id}
              start={draft}
              onCancel={back}
              onTry={(rule, offers) => setTrying(rule && { rule, offers })}
              onSave={(rule, offers) => {
                change((w) => setNetwork(w, putRule({ ...w.network, offers }, rule)));
                back();
              }}
            />
          )}
          {id === GUIDE && <Guide onDone={back} />}
          {id !== GUIDE && <TestBox network={n} trying={draft ? trying : null} />}
        </Side>
      </div>
    </div>
  );
}

function CompanyName() {
  const { t, work } = useStore();
  const { name: given } = work.network;
  const [name, setName] = useState(given);
  useEffect(() => setName(given), [given]);
  return (
    <Field label={t("Company or brand", "Firma oder Marke")} className="company-name">
      {(aria) => (
        <input
          {...aria}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            if (name.trim() && name.trim() !== given) change((w) => rename(w, name.trim()));
            else setName(given);
          }}
        />
      )}
    </Field>
  );
}

/** Written by the AI service. None applies before a person compared it with its source. */
function Drafts({ drafts, onRemove }: { drafts: Rule[]; onRemove: (r: Rule) => void }) {
  const { t, work, today } = useStore();
  const accept = (which: Rule) =>
    change((w) => {
      const rules = w.network.brand.rules.map((r) =>
        r.id === which.id && r.approval
          ? { ...r, approval: { ...r.approval, status: "approved" as const, on: today } }
          : r,
      );
      return setNetwork(w, { brand: { ...w.network.brand, rules } });
    });
  return (
    <section className="group drafts" aria-labelledby="drafts">
      <h2 className="group-head" id="drafts">
        <Sparkles aria-hidden="true" />
        {t(
          `${plural(drafts.length, "draft", "drafts")} from your guide`,
          `${plural(drafts.length, "Entwurf", "Entwürfe")} aus Ihrem Leitfaden`,
        )}
      </h2>
      <p className="group-note">
        {t(
          "None of them is applied yet. Compare each one with the sentence it came from.",
          "Noch gilt keiner davon. Vergleichen Sie jeden mit dem Satz, aus dem er stammt.",
        )}
      </p>
      <ul>
        {drafts.map((r) => (
          <li key={r.id} className="row tall">
            <KindIcon kind={r.type} />
            <p>
              <b>{t(...KINDS[r.type].name)}</b> {describe(r, work.network, t)}
              <small>
                {t("Your guide:", "Ihr Leitfaden:")} <q>{r.approval?.source_quote}</q>
              </small>
            </p>
            <span className="actions">
              <Button onClick={() => accept(r)}>{t("Accept", "Übernehmen")}</Button>
              <Button look="plain" onClick={() => setHash(r.id)}>
                {t("Change", "Ändern")}
              </Button>
              <Button look="plain" onClick={() => onRemove(r)}>
                {t("Reject", "Verwerfen")}
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Guide({ onDone }: { onDone: () => void }) {
  const { t } = useStore();
  const live = useLive<DraftAnswer>("/api/draft");
  const [guide, setGuide] = useState("");
  const [error, setError] = useState("");
  const busy = live.status === "running";
  const off = live.live && !live.live.ready;
  async function start() {
    const text = guide.trim();
    if (text.length < 40) {
      return setError(
        t(
          "Paste at least a few sentences of your guide.",
          "Fügen Sie mindestens ein paar Sätze Ihres Leitfadens ein.",
        ),
      );
    }
    if (text.length > MAX_GUIDE) {
      return setError(
        t(
          `This is ${text.length} characters. Paste at most ${MAX_GUIDE}: the parts about wording.`,
          `Das sind ${text.length} Zeichen. Höchstens ${MAX_GUIDE} gehen auf einmal: die Teile über Sprache.`,
        ),
      );
    }
    setError("");
    const answer = await live.run({ guide: text });
    if (!answer?.rules.length) return;
    change((w) => {
      const rules = [...w.network.brand.rules];
      for (const r of answer.rules) {
        const used = [...ruleIds(w.network), ...rules.map((x) => x.id)];
        rules.push({ ...r, id: freeId(r.id, used, "rule") });
      }
      return setNetwork(w, { brand: { ...w.network.brand, rules } });
    });
    onDone();
  }
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && !off) void start();
      }}
    >
      <p>
        {t(
          "Each draft comes with the sentence it was taken from. Nothing applies until you accept it.",
          "Zu jedem Entwurf gehört der Satz, aus dem er stammt. Nichts gilt, bevor Sie es übernehmen.",
        )}
      </p>
      <Field
        label={t("Your guide, the parts about wording", "Ihr Leitfaden, die Teile über Sprache")}
        error={error}
      >
        {(aria) => (
          <textarea
            {...aria}
            rows={12}
            value={guide}
            onChange={(e) => setGuide(e.target.value)}
            readOnly={busy}
          />
        )}
      </Field>
      {live.error && (
        <p role="alert" className="error">
          {live.error.code === "cancelled" ? t("Stopped.", "Gestoppt.") : failure(live.error, t)}
        </p>
      )}
      {live.status === "done" && !live.result?.rules.length && (
        <p role="alert" className="error">
          {t(
            "No rule about wording was found in this text. Try the pages that say how you write.",
            "In diesem Text wurde keine Regel zur Sprache gefunden. Versuchen Sie es mit den Seiten, auf denen steht, wie Sie schreiben.",
          )}
        </p>
      )}
      {busy ? (
        <Progress steps={live.steps} onStop={live.stop} />
      ) : (
        <div className="actions">
          <Button type="submit" look="primary" aria-disabled={off || undefined}>
            {t("Draft rules", "Regeln entwerfen")}
          </Button>
          <Button onClick={onDone}>{t("Cancel", "Abbrechen")}</Button>
          <p className="quiet">
            {off ? (
              failure({ code: "not_configured", message: "" }, t)
            ) : (
              <>
                {t("This is one request.", "Das ist eine Anfrage.")} <Runs quota={live.quota} />
              </>
            )}
          </p>
        </div>
      )}
      <p className="quiet privacy">
        {t(
          "Your text goes to an AI service to create the drafts. We do not store it. Do not enter personal or confidential data.",
          "Ihr Text geht an einen KI-Dienst, der die Entwürfe schreibt. Wir speichern ihn nicht. Geben Sie keine persönlichen oder vertraulichen Daten ein.",
        )}{" "}
        <PrivacyLink />
      </p>
    </form>
  );
}

function TestBox({ network, trying }: { network: Network; trying: Trying }) {
  const { t, lang, today, work } = useStore();
  const [text, setText] = useState("");
  const [placeId, setPlaceId] = useState("");
  const n = useMemo(() => {
    if (!trying) return network;
    const rule = isOwn(trying.rule) ? trying.rule : { ...trying.rule, approval: null };
    return putRule({ ...network, offers: trying.offers }, rule);
  }, [network, trying]);
  const place = n.locations.find((p) => p.id === placeId) ?? n.locations[0];
  const textLang = detectLanguage(text);
  const findings = useMemo(() => {
    if (!text.trim()) return [];
    // A detail that has to appear is only looked for in its own channel, such as the imprint.
    const only = n.rules.find((r) => r.id === trying?.rule.id)?.channels?.[0] ?? "website";
    return checkText(text, textLang, today, only, place ?? blankLocation("test", "-", lang), n);
  }, [text, textLang, today, place, lang, n, trying]);
  const tone = trying
    ? trying.rule.type === "judgement"
    : n.brand.rules.some((r) => r.type === "judgement");
  return (
    <section className="test">
      {trying && <h3>{t("Try this rule", "Diese Regel ausprobieren")}</h3>}
      <Field
        label={t("Text to try", "Text zum Ausprobieren")}
        hint={t(
          "Type or paste anything. It stays in your browser.",
          "Tippen oder einfügen. Der Text bleibt in Ihrem Browser.",
        )}
      >
        {(aria) => (
          <textarea {...aria} rows={5} value={text} onChange={(e) => setText(e.target.value)} />
        )}
      </Field>
      {work.network.locations.length > 0 && n.rules.some((r) => r.type !== "offers") && (
        <Field label={t("As if published by", "Als käme er von")}>
          {(aria) => (
            <select {...aria} value={place?.id} onChange={(e) => setPlaceId(e.target.value)}>
              {n.locations.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {text.trim() !== "" && (
        <>
          <p role="status">
            <b>
              {findings.length
                ? t(
                    `${plural(findings.length, "thing", "things")} found`,
                    `${plural(findings.length, "Stelle", "Stellen")} gefunden`,
                  )
                : t("Nothing found", "Nichts gefunden")}
            </b>
          </p>
          <Marked text={text} lang={textLang} findings={findings} />
          <ol className="findings">
            {findings.map((f, i) => (
              <FindingItem
                key={`${f.rule_id}|${f.start}|${i}`}
                f={f}
                number={i + 1}
                network={n}
                place={place}
              />
            ))}
          </ol>
        </>
      )}
      {tone && (
        <p className="quiet">
          {t(
            "Tone rules are not tried here. They need the AI service, so you start them in the quick check or in the overview.",
            "Tonregeln werden hier nicht ausprobiert. Sie brauchen den KI-Dienst, also starten Sie sie im Schnelltest oder in der Übersicht.",
          )}
        </p>
      )}
    </section>
  );
}
