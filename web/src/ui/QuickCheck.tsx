"use client";
import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Copy as CopyIcon,
  Ellipsis,
  FilePlus2,
  ListChecks,
  MessageSquareText,
  PenLine,
  AudioLines,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  type ReactNode,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type Example, brandOf, example } from "@/data";
import { countWords } from "@/engine/franchise";
import { detectLanguage, sentences } from "@/engine/matcher";
import { applyEdit } from "@/engine/offsets";
import type { Lang } from "@/engine/types";
import { useLive } from "@/lib/live/use-live";
import type { ToneAnswer } from "@/server/tone";
import {
  EMPTY,
  follow,
  keyed,
  networkOf,
  type QuickForm,
  type RuleField,
  scopeOf,
} from "@/setup/quick";
import {
  checkText,
  MAX_BATCH_CHARS,
  repaired,
  ruleCount,
  type Shown,
  signature,
  toneRulesOf,
} from "@/setup/results";
import { change, keepQuick, openOwn, readQuick, useStore } from "@/setup/store";
import { describe, KINDS, plural, type T } from "@/setup/words";
import { emptyWork, MAX_TEXT, setNetwork } from "@/setup/work";
import { Editor } from "./Editor";
import { exampleTitle, SHOWN } from "./examples";
import { Button, Item, KindIcon, Menu, Modal, PageHead, Popover, useMedia } from "./kit";
import { day, failure, Field, PrivacyLink, Progress, Runs, Toast } from "./parts";
import { type Scope, Suggestions } from "./Suggestions";

interface Tone {
  /** The tone rules it was read with. Others make it worthless. */
  rules: string;
  /** The text that was read. The findings already follow later edits. */
  read: string;
  findings: Shown[];
  dropped: number;
  saved?: Example;
}
type Tab = "suggestions" | "rules";

export function QuickCheck() {
  const { t, lang, work, ready, today, isExample } = useStore();
  const [form, setForm] = useState<QuickForm>(EMPTY);
  const [tab, setTab] = useState<Tab>("rules");
  const [sheet, setSheet] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<RuleField | "text", string>>>({});
  const [tone, setTone] = useState<Tone | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [before, setBefore] = useState<{ text: string; tone: Tone | null; n: number } | null>(null);
  const live = useLive<ToneAnswer>("/api/tone");
  const router = useRouter();
  const beside = useMedia("(min-width: 900px)");
  const area = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const now = useRef("");
  /** Where the pointer was when the panel last changed under it. */
  const turned = useRef({ at: 0, x: 0, y: 0 });

  function put(next: Partial<QuickForm>) {
    setForm((f) => {
      const all = { ...f, ...next };
      keepQuick(all);
      return all;
    });
    if (next.text !== undefined) {
      const to = next.text;
      const from = now.current;
      now.current = to;
      setTone((x) => x && { ...x, findings: follow(x.findings, from, to) });
    }
  }

  const { text } = form;
  const hasOwn = ruleCount(work.network) > 0;
  const use = form.use || (hasOwn ? "own" : "here");
  const saved = example(use);
  const here = useMemo(() => networkOf(form, lang), [form, lang]);
  const place = work.network.locations.find((p) => p.id === form.place);
  const textLang: Lang = saved && text === saved.text ? saved.lang : detectLanguage(text);

  const scope = useMemo((): Scope => {
    const network = saved
      ? { ...emptyWork().network, brand: brandOf(saved) }
      : use === "own"
        ? work.network
        : here.network;
    return { ...scopeOf(network, use === "own" ? place : undefined), lang: textLang, today };
  }, [saved, use, work.network, here.network, place, textLang, today]);
  const tones = useMemo(
    () => toneRulesOf(scope.network.brand.rules, scope.lang),
    [scope.network, scope.lang],
  );
  const toneNow = tone && tone.rules === signature(tones) ? tone : null;
  const tooLong = text.trimEnd().length > MAX_TEXT;

  // Typing stays smooth in a long text, the lines under the words follow.
  const slow = useDeferredValue(text);
  const exact = useMemo(
    () =>
      slow.trim() && slow.length <= MAX_TEXT + 100 && !tooLong
        ? checkText(slow, scope.lang, today, "other", scope.place, scope.network)
        : [],
    [slow, tooLong, scope, today],
  );
  const all = useMemo(
    () => keyed([...follow(exact, slow, text), ...(toneNow?.findings ?? [])]),
    [exact, toneNow, slow, text],
  );
  const gone = new Set(form.dismissed);
  const remarks = all.filter((r) => !gone.has(r.key));
  const active = remarks.some((r) => r.key === picked) ? picked : (remarks[0]?.key ?? null);
  const fixes = useMemo(
    () =>
      repaired(
        text,
        remarks.map((r) => ({ ...r, rewrite: null })),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [text, all, form.dismissed],
  );
  const waiting = live.status === "running";
  const off = live.live && !live.live.ready;
  const anyRule = ruleCount(scope.network) > 0;
  const reading = Boolean(text.trim());

  function open(e: Example) {
    live.reset();
    put({ text: e.text, use: e.id, dismissed: [] });
    setErrors({});
    setPicked(null);
    setTone({
      rules: signature(toneRulesOf(brandOf(e).rules, e.lang)),
      read: e.text,
      findings: e.findings,
      dropped: 0,
      saved: e,
    });
    setTab("suggestions");
  }

  useEffect(() => {
    if (!ready) return;
    const kept = readQuick<QuickForm>();
    if (kept) {
      now.current = kept.text ?? "";
      setForm({ ...EMPTY, ...kept });
      const e = example(kept.use);
      if (e && e.text === kept.text) open(e);
      else if (kept.text) setTab("suggestions");
    } else if (hasOwn) setTab("suggestions");
    const wanted = example(new URLSearchParams(window.location.search).get("example"));
    if (wanted) {
      window.history.replaceState(null, "", "/");
      open(wanted);
    }
    // Only once, when the browser storage has been read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  async function readTone() {
    const sent = text.trimEnd();
    if (waiting || !sent.trim()) return;
    if (sent.length > MAX_BATCH_CHARS) {
      return setErrors({
        text: t(
          `For the tone check a text can have at most ${MAX_BATCH_CHARS} characters. This one has ${sent.length}.`,
          `Für die Tonprüfung darf ein Text höchstens ${MAX_BATCH_CHARS} Zeichen haben. Dieser hat ${sent.length}.`,
        ),
      });
    }
    setErrors({});
    const rules = signature(tones);
    const answer = await live.run({
      lang: textLang,
      rules: tones.map(({ id, severity, rule, breaks, fine }) => ({
        id,
        severity,
        rule,
        breaks,
        fine,
      })),
      texts: [{ id: "t1", text: sent }],
    });
    if (!answer) return;
    const found = answer.findings.map((f) => ({ ...f, rule_type: "judgement", fix: null }));
    setTone({
      rules,
      read: sent,
      findings: follow(found, sent, now.current),
      dropped: answer.dropped,
    });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const wrong: typeof errors = use === "here" ? { ...here.errors } : {};
    const length = text.trimEnd().length;
    if (!text.trim()) wrong.text = t("Paste a text first.", "Fügen Sie zuerst einen Text ein.");
    if (tooLong) {
      wrong.text = t(
        `This text has ${length} characters. At most ${MAX_TEXT} can be checked at once.`,
        `Dieser Text hat ${length} Zeichen. Auf einmal gehen höchstens ${MAX_TEXT}.`,
      );
    }
    if (use === "here" && !Object.keys(wrong).length && !anyRule) {
      wrong.avoid = t(
        "Fill in at least one of these fields.",
        "Füllen Sie mindestens eines dieser Felder aus.",
      );
    }
    setErrors(wrong);
    if (Object.keys(wrong).length) {
      if (wrong.text) {
        setSheet(false);
        setTimeout(() => area.current?.focus());
      }
      return;
    }
    turned.current.at = Date.now();
    setTab("suggestions");
    setTimeout(() => heading.current?.focus());
    const fresh = toneNow?.read === text.trimEnd();
    if (use === "here" && tones.length && !fresh && !off) void readTone();
  }

  function rewriteText(next: string, n: number) {
    setBefore({ text, tone, n });
    put({ text: next });
    setPicked(null);
    heading.current?.focus();
  }
  function blank() {
    live.reset();
    setTone(null);
    setPicked(null);
    setErrors({});
    setBefore(null);
    put({ text: "", use: "", dismissed: [] });
    setTab(hasOwn ? "suggestions" : "rules");
    setSheet(false);
    area.current?.focus();
  }
  function keepRules() {
    if (isExample) openOwn();
    const { rules } = here.network.brand;
    change((w) => setNetwork(w, { brand: { ...w.network.brand, rules } }));
    router.push("/rules");
  }

  const n = remarks.length;
  const onlyTone =
    scope.network.brand.rules.every((r) => r.type === "judgement") && !scope.network.rules.length;
  const title = !reading
    ? t("Suggestions", "Hinweise")
    : tooLong || !anyRule || (onlyTone && !toneNow && !n)
      ? t("Nothing was checked", "Es wurde nichts geprüft")
      : n
        ? t(
            `${plural(n, "thing", "things")} to look at`,
            `${plural(n, "Stelle", "Stellen")} zum Ansehen`,
          )
        : waiting
          ? t("Nothing found so far", "Bisher nichts gefunden")
          : gone.size && all.length
            ? t("Nothing left to look at", "Nichts mehr offen")
            : t("No problems found in this text", "In diesem Text wurde nichts gefunden");

  const toneBox = reading && tones.length > 0 && !tooLong && (
    <ToneBox
      tone={toneNow}
      changed={toneNow !== null && toneNow.read !== text.trimEnd()}
      off={Boolean(off)}
      running={waiting}
      runs={<Runs quota={live.quota} />}
      onRead={() => void readTone()}
    >
      {waiting && <Progress steps={live.steps} onStop={live.stop} />}
      {live.error && !waiting && (
        <p role="alert" className="error">
          {live.error.code === "cancelled"
            ? t("Stopped. The tone was not checked.", "Gestoppt. Der Ton wurde nicht geprüft.")
            : failure(live.error, t)}
        </p>
      )}
      {toneNow && toneNow.dropped > 0 && (
        <p className="quiet">
          {t(
            `${plural(toneNow.dropped, "remark was", "remarks were")} left out, because the quoted words are not in the text.`,
            `${plural(toneNow.dropped, "Hinweis fehlt", "Hinweise fehlen")}, weil die zitierten Wörter nicht im Text stehen.`,
          )}
        </p>
      )}
    </ToneBox>
  );

  const panel = (
    <div
      className="review"
      onClickCapture={(e) => {
        // The second half of a double click must not press what moved under it.
        const { at, x, y } = turned.current;
        const same = Math.hypot(e.clientX - x, e.clientY - y) < 12;
        if (Date.now() - at < 500 && same) {
          e.preventDefault();
          e.stopPropagation();
        } else turned.current = { at: 0, x: e.clientX, y: e.clientY };
      }}
    >
      <div className="big-tabs" role="group" aria-label={t("Panel", "Bereich")}>
        <button
          type="button"
          aria-pressed={tab === "suggestions"}
          onClick={() => setTab("suggestions")}
        >
          <MessageSquareText aria-hidden="true" />
          {t("Suggestions", "Hinweise")}
          {remarks.length > 0 && <span className="badge">{remarks.length}</span>}
        </button>
        <button type="button" aria-pressed={tab === "rules"} onClick={() => setTab("rules")}>
          <ListChecks aria-hidden="true" />
          {t("Rules", "Regeln")}
        </button>
      </div>
      {tab === "suggestions" ? (
        <div className="review-body">
          <h2 ref={heading} tabIndex={-1}>
            {title}
          </h2>
          {saved && reading && (
            <p className="quiet example-note">
              {t(
                `Example. ${brandOf(saved).name} and its rules are made up.`,
                `Beispiel. ${brandOf(saved).name} und die Regeln sind erfunden.`,
              )}
            </p>
          )}
          {!reading && (
            <p className="quiet hint-block">
              {t(
                "Paste or write a text on the left. What breaks a rule is underlined at once, and explained here.",
                "Fügen Sie links einen Text ein, oder schreiben Sie ihn. Was gegen eine Regel verstößt, wird sofort unterstrichen und hier erklärt.",
              )}
            </p>
          )}
          <Suggestions
            text={text}
            remarks={remarks}
            active={active}
            scope={scope}
            fixes={fixes.fixes}
            dismissed={all.length - n}
            onPick={(key) => {
              setPicked(key);
              document
                .querySelector(`mark[data-key="${CSS.escape(key)}"]`)
                ?.scrollIntoView({ block: "nearest" });
            }}
            onAccept={(offer) => rewriteText(applyEdit(text, offer), 1)}
            onAcceptAll={() => rewriteText(fixes.text, fixes.fixes)}
            onDismiss={(key) => {
              put({ dismissed: [...form.dismissed, key] });
              heading.current?.focus();
            }}
            onRestore={() => put({ dismissed: [] })}
            onEdit={(r) => {
              setSheet(false);
              setTimeout(() => {
                area.current?.focus();
                area.current?.setSelectionRange(r.start, r.end);
              });
            }}
          >
            {toneBox}
          </Suggestions>
          {reading && !n && !waiting && anyRule && !tooLong && (
            <div className="all-good">
              <CircleCheck aria-hidden="true" />
              <p>{checkedWith(scope, toneNow, tones.length > 0, t)}</p>
            </div>
          )}
          {use === "here" && !hasOwn && reading && anyRule && (
            <p className="keep">
              <Button look="plain" onClick={keepRules}>
                {t(
                  "Keep these rules and check all locations",
                  "Diese Regeln behalten und alle Standorte prüfen",
                )}
              </Button>
            </p>
          )}
        </div>
      ) : (
        <form noValidate onSubmit={submit} className="review-form">
          <div className="review-body">
            <h2>{t("What should be checked?", "Was soll geprüft werden?")}</h2>
            {(hasOwn || saved) && (
              <Field label={t("Check it against", "Prüfen mit")}>
                {(aria) => (
                  <select
                    {...aria}
                    value={use}
                    onChange={(e) => {
                      live.reset();
                      put({ use: e.target.value, dismissed: [] });
                    }}
                  >
                    {hasOwn && (
                      <option value="own">
                        {work.network.name === "My company"
                          ? t("Your", "Ihre")
                          : `${work.network.name}:`}{" "}
                        {plural(ruleCount(work.network), t("rule", "Regel"), t("rules", "Regeln"))}
                      </option>
                    )}
                    <option value="here">
                      {t("Rules I fill in here", "Regeln, die ich hier eintrage")}
                    </option>
                    {saved && (
                      <option value={saved.id}>
                        {t(
                          `${brandOf(saved).name}, a made-up company`,
                          `${brandOf(saved).name}, eine erfundene Firma`,
                        )}
                      </option>
                    )}
                  </select>
                )}
              </Field>
            )}
            {use === "here" ? (
              <RulesHere form={form} errors={errors} put={put} />
            ) : (
              <>
                {use === "own" && work.network.locations.length > 0 && (
                  <Field
                    label={t("Published by (optional)", "Veröffentlicht von (optional)")}
                    hint={t(
                      "Then contact details are checked too.",
                      "Dann werden auch die Kontaktdaten geprüft.",
                    )}
                  >
                    {(aria) => (
                      <select
                        {...aria}
                        value={form.place}
                        onChange={(e) => put({ place: e.target.value })}
                      >
                        <option value="">{t("No location", "Kein Standort")}</option>
                        {work.network.locations.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                )}
                <Applied scope={scope} />
                {use === "own" && (
                  <p>
                    <Link href="/rules">{t("Change your rules", "Ihre Regeln ändern")}</Link>
                  </p>
                )}
              </>
            )}
          </div>
          <div className="review-foot">
            <Button type="submit" look="primary">
              {t("Check text", "Text prüfen")}
            </Button>
            <p className="quiet">
              {off ? (
                t(
                  "Tone checks are switched off right now. The rest works.",
                  "Tonprüfungen sind gerade abgeschaltet. Der Rest funktioniert.",
                )
              ) : (
                <>
                  {t("Tone checks:", "Tonprüfungen:")} <Runs quota={live.quota} />
                </>
              )}
            </p>
            <p className="quiet privacy">
              {t(
                "Words, names and sentences are checked in your browser. Only for a tone check, your text goes to an AI service. We do not store it. Do not enter personal or confidential data.",
                "Wörter, Namen und Sätze prüft Ihr Browser. Nur für eine Tonprüfung geht Ihr Text an einen KI-Dienst. Wir speichern ihn nicht. Geben Sie keine persönlichen oder vertraulichen Daten ein.",
              )}{" "}
              <PrivacyLink />
            </p>
          </div>
        </form>
      )}
    </div>
  );

  const undoToast = before && (
    <Toast
      key={before.text}
      onClose={() => setBefore(null)}
      action={[
        t("Undo", "Rückgängig"),
        () => {
          put({ text: before.text });
          setTone(before.tone);
          setBefore(null);
        },
      ]}
    >
      {before.n === 1
        ? t("The text was changed.", "Der Text wurde geändert.")
        : t(`${before.n} corrections are in the text.`, `${before.n} Korrekturen sind im Text.`)}
    </Toast>
  );
  const worst = remarks.some((r) => r.severity === "error") ? "fix" : "look";
  return (
    <div className="page quick">
      <PageHead icon={PenLine} title={t("Quick check", "Schnelltest")}>
        {reading && (
          <Popover
            trigger={
              <button type="button" className={`btn line verdict-pill ${n ? worst : "clear"}`}>
                {tooLong || !anyRule ? (
                  <CircleDashed aria-hidden="true" />
                ) : n ? (
                  <CircleAlert aria-hidden="true" />
                ) : (
                  <CircleCheck aria-hidden="true" />
                )}
                <span>
                  <b>{n || ""}</b> {n ? t("to look at", "zum Ansehen") : t("Result", "Ergebnis")}
                </span>
              </button>
            }
          >
            <Facts text={text} scope={scope} tone={toneNow} hasTone={tones.length > 0} n={n} />
          </Popover>
        )}
        {reading && (
          <Button icon={FilePlus2} onClick={blank}>
            {t("New text", "Neuer Text")}
          </Button>
        )}
        <Menu
          align="end"
          wide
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
          {reading && (
            <Item
              icon={CopyIcon}
              onSelect={() => void navigator.clipboard?.writeText(text).catch(() => {})}
            >
              {t("Copy the text", "Text kopieren")}
            </Item>
          )}
          {SHOWN.map((id) => example(id)!).map((e) => (
            <Item key={e.id} icon={MessageSquareText} onSelect={() => open(e)}>
              {t("Example", "Beispiel")}: {exampleTitle(e, t)}
            </Item>
          ))}
        </Menu>
      </PageHead>
      <div className="desk">
        <div className="writing">
          <Editor
            ref={area}
            text={text}
            lang={textLang}
            remarks={remarks}
            active={beside || sheet ? active : picked}
            onChange={(next) => {
              put({ text: next });
              if (errors.text) setErrors({});
            }}
            onPick={(key, click) => {
              setPicked(key);
              setTab("suggestions");
              if (click && !beside) setSheet(true);
            }}
            label={t("Text", "Text")}
            placeholder={t(
              "Paste a text one of your locations published, or write one.",
              "Text eines Standorts einfügen oder schreiben.",
            )}
            invalid={Boolean(errors.text)}
            describedBy={errors.text ? "text-error" : undefined}
          >
            {errors.text && (
              <p id="text-error" role="alert" className="error">
                {errors.text}
              </p>
            )}
            {!reading && ready && (
              <div className="try">
                <h2>{t("Or open an example", "Oder ein Beispiel öffnen")}</h2>
                <ul>
                  {SHOWN.map((id) => example(id)!).map((e) => (
                    <li key={e.id}>
                      <button type="button" onClick={() => open(e)}>
                        <MessageSquareText aria-hidden="true" />
                        <span>
                          <b>{exampleTitle(e, t)}</b>
                          <span lang={e.lang}>{e.text}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Editor>
          <p className="counts">
            {reading && (
              <>
                <span>{plural(countWords(text), t("word", "Wort"), t("words", "Wörter"))}</span>
                <span>{textLang === "de" ? t("German", "Deutsch") : t("English", "Englisch")}</span>
              </>
            )}
            <span className="stays">
              {t(
                "Your text stays in your browser. Only a tone check sends it to an AI service.",
                "Ihr Text bleibt in Ihrem Browser. Nur eine Tonprüfung schickt ihn an einen KI-Dienst.",
              )}{" "}
              <PrivacyLink />
            </span>
          </p>
        </div>
        {beside ? (
          <aside className="review-side" aria-label={t("Result", "Ergebnis")}>
            {panel}
          </aside>
        ) : (
          <div className="dock">
            <Button
              look={n ? "primary" : "line"}
              icon={n ? CircleAlert : MessageSquareText}
              onClick={() => {
                setTab("suggestions");
                setSheet(true);
              }}
            >
              {title}
            </Button>
            <Button
              icon={ListChecks}
              onClick={() => {
                setTab("rules");
                setSheet(true);
              }}
            >
              {t("Rules", "Regeln")}
            </Button>
          </div>
        )}
      </div>
      {!beside && (
        <Modal
          open={sheet}
          onClose={() => setSheet(false)}
          title={t("Result", "Ergebnis")}
          kind="sheet"
          headless
        >
          {panel}
          {undoToast}
        </Modal>
      )}
      {(beside || !sheet) && undoToast}
    </div>
  );
}

function RulesHere({
  form,
  errors,
  put,
}: {
  form: QuickForm;
  errors: Partial<Record<RuleField, string>>;
  put: (next: Partial<QuickForm>) => void;
}) {
  const { t } = useStore();
  const input = (key: RuleField, label: string, placeholder?: string) => (
    <Field label={label} error={errors[key]}>
      {(aria) => (
        <input
          {...aria}
          inputMode={key === "longest" ? "numeric" : undefined}
          value={form[key]}
          placeholder={placeholder}
          onChange={(e) => put({ [key]: e.target.value })}
        />
      )}
    </Field>
  );
  return (
    <>
      {input("avoid", t("Words to avoid", "Wörter vermeiden"), t("free, cheap", "gratis, billig"))}
      {input(
        "names",
        t("Names, spelled right", "Namen, richtig geschrieben"),
        t("your brand, your products", "Ihre Marke, Ihre Produkte"),
      )}
      <div className="pair">
        {input("longest", t("Most words in a sentence", "Höchstens Wörter pro Satz"))}
        <Field label={t("German texts say", "Anrede")}>
          {(aria) => (
            <select
              {...aria}
              value={form.form}
              onChange={(e) => put({ form: e.target.value as QuickForm["form"] })}
            >
              <option value="">{t("du or Sie", "du oder Sie")}</option>
              <option value="du">du</option>
              <option value="Sie">Sie</option>
            </select>
          )}
        </Field>
      </div>
      {input(
        "tone",
        t("Tone, in one sentence (optional)", "Ton, in einem Satz (optional)"),
        t("Do not talk down other shops.", "Andere Anbieter nicht schlechtmachen."),
      )}
    </>
  );
}

function Applied({ scope }: { scope: Scope }) {
  const { t } = useStore();
  const n = scope.network;
  return (
    <ul className="applied">
      {[...n.brand.rules, ...n.rules].map((r) => (
        <li key={r.id}>
          <KindIcon kind={r.type} />
          <span>
            <b>{t(...KINDS[r.type].name)}</b>
            {describe(r, n, t)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ToneBox({
  tone,
  changed,
  off,
  running,
  runs,
  onRead,
  children,
}: {
  tone: Tone | null;
  changed: boolean;
  off: boolean;
  running: boolean;
  runs: ReactNode;
  onRead: () => void;
  children?: ReactNode;
}) {
  const { t } = useStore();
  return (
    <div className="tone-box">
      {!running && (
        <div className="tone-line">
          {changed || !tone ? (
            <TriangleAlert aria-hidden="true" />
          ) : (
            <AudioLines aria-hidden="true" />
          )}
          <p>
            {!tone
              ? t("The tone was not checked.", "Der Ton wurde nicht geprüft.")
              : changed
                ? t(
                    "You changed the text after its tone was read.",
                    "Sie haben den Text geändert, nachdem sein Ton gelesen wurde.",
                  )
                : tone.saved
                  ? t(
                      `Tone: saved answer from ${day(tone.saved.recorded_on, "en")}.`,
                      `Ton: gespeicherte Antwort vom ${day(tone.saved.recorded_on, "de")}.`,
                    )
                  : t(
                      "The tone was checked by an AI service.",
                      "Der Ton wurde von einem KI-Dienst geprüft.",
                    )}{" "}
            {(changed || !tone) && !off && (
              <>
                {t(
                  "A check sends your text to an AI service. We do not store it. Do not enter personal or confidential data.",
                  "Eine Prüfung schickt Ihren Text an einen KI-Dienst. Wir speichern ihn nicht. Geben Sie keine persönlichen oder vertraulichen Daten ein.",
                )}{" "}
                {runs}
              </>
            )}
            {(changed || !tone) &&
              off &&
              t(
                "Tone checks are switched off right now.",
                "Tonprüfungen sind gerade abgeschaltet.",
              )}
          </p>
          {(changed || !tone) && !off && (
            <Button onClick={onRead}>{t("Check the tone", "Ton prüfen")}</Button>
          )}
        </div>
      )}
      {children}
    </div>
  );
}

function checkedWith(scope: Scope, tone: Tone | null, hasTone: boolean, t: T): string {
  const exact =
    scope.network.brand.rules.filter((r) => r.type !== "judgement" && r.lang.includes(scope.lang))
      .length + scope.network.rules.length;
  const language = scope.lang === "de" ? t("German", "Deutsch") : t("English", "Englisch");
  return [
    t(
      `Read as ${language}, checked with ${plural(exact, "exact rule", "exact rules")}.`,
      `Als ${language} gelesen, mit ${plural(exact, "exakten Regel", "exakten Regeln")} geprüft.`,
    ),
    !hasTone
      ? t("There is no tone rule for it.", "Eine Tonregel gibt es dafür nicht.")
      : tone
        ? t("The tone was read too.", "Auch der Ton wurde gelesen.")
        : t("Its tone was not.", "Sein Ton nicht."),
  ].join(" ");
}

function Facts({
  text,
  scope,
  tone,
  hasTone,
  n,
}: {
  text: string;
  scope: Scope;
  tone: Tone | null;
  hasTone: boolean;
  n: number;
}) {
  const { t } = useStore();
  const rows: [string, string | number][] = [
    [t("To look at", "Zum Ansehen"), n],
    [t("Words", "Wörter"), countWords(text)],
    [t("Sentences", "Sätze"), sentences(text, scope.lang).length],
    [t("Characters", "Zeichen"), text.length],
    [
      t("Read as", "Gelesen als"),
      scope.lang === "de" ? t("German", "Deutsch") : t("English", "Englisch"),
    ],
    [t("Rules", "Regeln"), ruleCount(scope.network)],
    [
      t("Tone", "Ton"),
      !hasTone
        ? t("no rule", "keine Regel")
        : tone
          ? t("read", "gelesen")
          : t("not checked", "nicht geprüft"),
    ],
  ];
  return (
    <>
      <h2>{t("Result", "Ergebnis")}</h2>
      <dl className="facts">
        {rows.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="quiet">
        {t(
          "There is no score. Each remark is a question to you.",
          "Es gibt keine Note. Jeder Hinweis ist eine Frage an Sie.",
        )}
      </p>
    </>
  );
}
