import { type FormEvent, Fragment, useState } from "react";
import { network } from "./data";
import {
  type Action,
  actionsFor,
  addDays,
  type Case,
  draftMessage,
  type Item,
  type LocationView,
  NEEDS_REASON,
  reasonFor,
} from "./engine/network";
import type { Lang } from "./engine/types";
import { Range } from "./Range";
import type { NetworkData } from "./useNetwork";
import { ACTION, day, PAST, STATE, STATUS, TREND } from "./words";

function Evidence({ item, cases }: { item: Item; cases: Case[] }) {
  const cuts = new Set([0, item.text.length]);
  for (const c of cases) cuts.add(c.start).add(c.end);
  const ordered = [...cuts].sort((a, b) => a - b);
  return (
    <blockquote lang={item.lang}>
      {ordered.slice(0, -1).map((start, i) => {
        const end = ordered[i + 1]!;
        const here = cases.filter((c) => c.start <= start && c.end >= end && c.end > c.start);
        const words = item.text.slice(start, end);
        if (!here.length) return <Fragment key={start}>{words}</Fragment>;
        const source = here.some((c) => c.rule_type !== "judgement") ? "code" : "model";
        return (
          <mark key={start} className={`mark ${source}`}>
            {words}
          </mark>
        );
      })}
    </blockquote>
  );
}

function Decide({
  c,
  today,
  onDecide,
}: {
  c: Case;
  today: string;
  onDecide: NetworkData["decide"];
}) {
  const options = actionsFor(c.status);
  const [action, setAction] = useState<Action | "">("");
  const [by, setBy] = useState("");
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState("");
  // After a decision the list of possible actions changes.
  const chosen = action && options.includes(action) ? action : "";
  const needsReason = chosen !== "" && NEEDS_REASON.includes(chosen);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!chosen) return;
    onDecide(c.key, {
      on: today,
      action: chosen,
      by: by.trim(),
      ...(reason.trim() && { reason: reason.trim() }),
      ...(chosen === "waive" && { until }),
    });
    setAction("");
    setReason("");
    setUntil("");
  }

  return (
    <form className="decide" onSubmit={submit}>
      <label className="field">
        Decision
        <select value={chosen} onChange={(e) => setAction(e.target.value as Action | "")}>
          <option value="">Choose</option>
          {options.map((a) => (
            <option key={a} value={a}>
              {ACTION[a]}
            </option>
          ))}
        </select>
      </label>
      {chosen && (
        <>
          <label className="field">
            Your name
            <input
              value={by}
              onChange={(e) => setBy(e.target.value)}
              required
              pattern=".*\S.*"
              maxLength={200}
            />
          </label>
          {needsReason && (
            <label className="field grow">
              Reason
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
                pattern=".*\S.*"
                maxLength={2000}
              />
            </label>
          )}
          {chosen === "waive" && (
            <label className="field">
              Until
              <input
                type="date"
                value={until}
                min={addDays(today, 1)}
                onChange={(e) => setUntil(e.target.value)}
                required
              />
            </label>
          )}
          <button type="submit" className="accept">
            Record
          </button>
        </>
      )}
    </form>
  );
}

function CaseBox({ c, view, data }: { c: Case; view: LocationView; data: NetworkData }) {
  const { status: s } = c;
  const waiting = s.needsConfirmation && s.state === "open";
  const lang = c.rule_type === "judgement" ? view.items.find((i) => i.id === c.item)?.lang : "en";
  return (
    <li className={`case ${c.rule_type === "judgement" ? "model" : "code"}`}>
      <p className="case-head">
        <strong>{STATE[waiting ? "to_confirm" : s.state]}</strong>
        <span>{c.severity}</span>
        <code>{c.rule_id}</code>
        {s.answerBy && (
          <span className={s.overdue ? "error" : ""}>
            answer by {day(s.answerBy)}
            {s.overdue && ", overdue"}
          </span>
        )}
        {s.state === "waived" && s.waivedUntil && <span>until {day(s.waivedUntil)}</span>}
      </p>
      <p>
        {c.quote && (
          <>
            <q className="quote">{c.quote}</q>{" "}
          </>
        )}
        <span lang={lang}>{c.message}</span>
      </p>
      <p className="quiet">Why: {reasonFor(c.rule_id, view.place, network, "en")}</p>
      {waiting && (
        <p className="quiet">
          A model found this (confidence {c.confidence}). It counts for nothing until a person
          confirms it.
        </p>
      )}
      <Decide c={c} today={data.source.today} onDecide={data.decide} />
      <ol className="history" aria-label="History">
        {s.history.map((e, i) => (
          <li key={i}>
            {day(e.on)}: {PAST[e.action]}
            {e.until && ` until ${day(e.until)}`} by {e.by}
            {e.reason && `. ${e.reason}`}
          </li>
        ))}
      </ol>
    </li>
  );
}

function Message({ view, data }: { view: LocationView; data: NetworkData }) {
  const [lang, setLang] = useState<Lang>(view.place.lang);
  const [copied, setCopied] = useState(false);
  const draft = draftMessage(view, data.source.now, network, lang);
  return (
    <details className="message">
      <summary>Draft a message to this location</summary>
      <p>
        Only confirmed, open points. Nothing is sent from here: read it, change it, then copy it.
      </p>
      <div className="controls">
        <label className="field">
          Language
          <select value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
            <option value="de">German</option>
            <option value="en">English</option>
          </select>
        </label>
      </div>
      <textarea
        key={draft}
        defaultValue={draft}
        rows={16}
        lang={lang}
        aria-label="Draft message"
        onChange={() => setCopied(false)}
      />
      <button
        type="button"
        onClick={async (e) => {
          const area = e.currentTarget.previousElementSibling as HTMLTextAreaElement;
          area.select();
          await navigator.clipboard.writeText(area.value);
          setCopied(true);
        }}
      >
        Copy
      </button>{" "}
      <span aria-live="polite">{copied && "Copied"}</span>
    </details>
  );
}

export function LocationPage({ id, data }: { id: string; data: NetworkData }) {
  const view = data.views.find((v) => v.place.id === id);
  if (!view) {
    return (
      <p>
        This location is not in the current data. <a href="#/">Back to all locations</a>
      </p>
    );
  }
  const { place } = view;
  const withCases = view.items.filter((i) => view.cases.some((c) => c.item === i.id));
  const without = view.items.filter((i) => !withCases.includes(i));
  const exceptions = network.changes
    .filter((c) => c.target === `location ${place.id}` || c.target === `region ${place.region}`)
    .flatMap((c) => c.adjust ?? []);
  const text = (i: Item) => (
    <p className="where-from">
      {day(i.date)}, {i.channel}
      {i.url && <span className="quiet"> {i.url}</span>}
    </p>
  );
  return (
    <>
      <p className="back">
        <a href="#/">All locations</a>
      </p>
      <h1>{place.name}</h1>
      <div className="facts">
        <div>
          <p className={`verdict ${view.status}`}>{STATUS[view.status]}</p>
          <p>
            {view.items.length} texts with {view.words} words, {day(data.source.now.from)} to{" "}
            {day(data.source.now.to)}.
            {view.silentChannels.length > 0 &&
              ` Nothing was provided from: ${view.silentChannels.join(", ")}.`}
          </p>
          {view.status === "nothing_checked" && (
            <p>That says nothing about this location, neither good nor bad.</p>
          )}
          {view.status === "not_enough_data" && (
            <p>
              Too little for a conclusion about the location. Single findings still need an answer.
            </p>
          )}
          {data.source.file && <p>Tone and framing were not checked. That needs a model.</p>}
        </div>
        {view.share && (
          <div>
            <p className="quiet">Texts with a violation, now and before</p>
            <Range now={view.share} before={view.earlier} />
            <p>{TREND[view.trend]}</p>
          </div>
        )}
        {!place.unknown && (
          <address>
            {place.legal_name}
            <br />
            {place.street}, {place.postcode} {place.city}
            <br />
            {place.phones[0]}
            <br />
            {place.emails[0]}
          </address>
        )}
      </div>
      {exceptions.map((e) => (
        <p key={e.rule} className="exception">
          Local exception for <code>{e.rule}</code>
          {e.until && ` until ${day(e.until)}`}: {e.reason} Approved by {e.approved_by}.
        </p>
      ))}

      {withCases.length > 0 && (
        <section>
          <h2>Findings</h2>
          {withCases.map((i) => {
            const cases = view.cases.filter((c) => c.item === i.id);
            return (
              <article key={i.id} className="item">
                <div>
                  {text(i)}
                  <Evidence item={i} cases={cases} />
                </div>
                <ul className="cases">
                  {cases.map((c) => (
                    <CaseBox key={c.key} c={c} view={view} data={data} />
                  ))}
                </ul>
              </article>
            );
          })}
        </section>
      )}
      {view.items.length > 0 && <Message view={view} data={data} />}
      {without.length > 0 && (
        <details>
          <summary>{without.length} texts without a finding</summary>
          {without.map((i) => (
            <div key={i.id} className="clean">
              {text(i)}
              <Evidence item={i} cases={[]} />
            </div>
          ))}
        </details>
      )}
    </>
  );
}
