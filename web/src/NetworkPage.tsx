import { useRef, useState } from "react";
import { network } from "./data";
import type { LocationView } from "./engine/network";
import { Range } from "./Range";
import type { NetworkData } from "./useNetwork";
import { day, percent, STATE, STATUS, TREND } from "./words";

type StateFilter = keyof typeof STATE | "";

function matches(view: LocationView, ruleId: string, state: StateFilter): boolean {
  if (!ruleId && !state) return true;
  return view.cases.some((c) => {
    if (ruleId && c.rule_id !== ruleId) return false;
    const waiting = c.status.needsConfirmation && c.status.state === "open";
    if (state === "to_confirm") return waiting;
    if (state === "overdue") return c.status.overdue;
    return !state || (c.status.state === state && !waiting);
  });
}

function OpenFile({ data }: { data: NetworkData }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const { source } = data;
  return (
    <div className="source">
      {source.file ? (
        <p>
          <strong>Your file: {source.file}.</strong> It was read in this browser and sent nowhere.
          It is checked with the rules and offers of the fictional brand Wendelrad, so the findings
          only show how the check works. For your own rules, use the command line.
          {data.views.some((v) => v.place.unknown) &&
            " Contact details, shop names and imprints were not checked for locations without a record."}
        </p>
      ) : (
        <p>
          <strong>Synthetic demo.</strong> A made-up franchise with 12 shops. Code rules run live in
          your browser, tone and framing are saved answers from {network.model},{" "}
          {day(network.recorded_on)}.
        </p>
      )}
      <div className="actions">
        <button type="button" onClick={() => input.current?.click()}>
          Open your own CSV
        </button>
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          hidden
          aria-label="CSV file"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              await data.openFile(file);
              setError("");
            } catch (problem) {
              setError(
                problem instanceof TypeError
                  ? 'This file is not UTF-8. In Excel, save it as "CSV UTF-8".'
                  : (problem as Error).message,
              );
            }
          }}
        />
        {source.file ? (
          <button type="button" className="plain" onClick={data.openDemo}>
            Back to the demo
          </button>
        ) : (
          <a href="./sample.csv" download="brandcheck-sample.csv">
            Sample file with the columns
          </a>
        )}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {source.problems.length > 0 && (
        <details>
          <summary>
            {source.problems.length} row{source.problems.length > 1 ? "s" : ""} not checked
          </summary>
          <ul className="plain-list">
            {source.problems.slice(0, 100).map((p) => (
              <li key={p.row}>
                Row {p.row}: {p.problem}
              </li>
            ))}
          </ul>
        </details>
      )}
      {source.older > 0 && (
        <p>{source.older} older texts are left out. Only the last two months are compared.</p>
      )}
    </div>
  );
}

function StatusRuleBox({ data }: { data: NetworkData }) {
  const { rule, setRule } = data;
  const field = (
    name: keyof typeof rule,
    label: string,
    max: number,
    toShown = (n: number) => n,
    fromShown = (n: number) => n,
  ) => (
    <label className="field">
      {label}
      <input
        type="number"
        min={1}
        max={max}
        value={toShown(rule[name])}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (n >= 1 && n <= max) setRule({ ...rule, [name]: fromShown(n) });
        }}
      />
    </label>
  );
  return (
    <details className="status-rule">
      <summary>How the status is decided</summary>
      <p>
        The line shows where the true share probably lies, given how little was checked (95% range).
        “Frequent” means that even the low end of that line is above {percent(rule.frequent_above)}.
        “Not enough data” means fewer than {rule.min_items} texts or {rule.min_words} words,
        whatever was found in them. A trend is only named if chance is an unlikely explanation.
        Findings that are disputed, waived or not yet confirmed do not count. The order is the head
        office’s list, not a ranking.
      </p>
      <div className="controls">
        {field("min_items", "Least number of texts", 1000)}
        {field("min_words", "Least number of words", 100000)}
        {field(
          "frequent_above",
          "“Frequent” above, in %",
          99,
          (n) => Math.round(n * 100),
          (n) => n / 100,
        )}
      </div>
    </details>
  );
}

export function NetworkPage({ data }: { data: NetworkData }) {
  const { source, views } = data;
  const [region, setRegion] = useState("");
  const [ruleId, setRuleId] = useState("");
  const [state, setState] = useState<StateFilter>("");
  const regions = [...new Set(views.map((v) => v.place.region))];
  const rules = [...new Set(views.flatMap((v) => v.cases.map((c) => c.rule_id)))].sort();
  const shown = views.filter(
    (v) => (!region || v.place.region === region) && matches(v, ruleId, state),
  );
  const select = <T extends string>(
    label: string,
    value: T,
    set: (v: T) => void,
    options: [string, string][],
  ) => (
    <label className="field">
      {label}
      <select value={value} onChange={(e) => set(e.target.value as T)}>
        <option value="">All</option>
        {options.map(([v, name]) => (
          <option key={v} value={v}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <>
      <h1>Does every location follow the brand rules?</h1>
      <p className="lead">
        For head offices with many franchise locations. It checks what each one publishes, shows the
        exact words and the rule, and says when there is too little to judge. People decide, not the
        tool.
      </p>
      <OpenFile data={data} />

      <div className="controls">
        {select(
          "Region",
          region,
          setRegion,
          regions.map((r) => [r, r]),
        )}
        {select(
          "Rule",
          ruleId,
          setRuleId,
          rules.map((r) => [r, r]),
        )}
        {select("Finding", state, setState, Object.entries(STATE))}
        <p className="count" aria-live="polite">
          {shown.length} of {views.length} locations, {day(source.now.from)} to {day(source.now.to)}
        </p>
      </div>

      <div className="sheet-table">
        <table className="network">
          <thead>
            <tr>
              <th scope="col">Location</th>
              <th scope="col">Checked</th>
              <th scope="col">
                Texts with a violation
                {source.earlier && (
                  <span className="key">
                    <span className="key-now">now</span>
                    <span className="key-before">before</span>
                  </span>
                )}
                <span className="scale" aria-hidden="true">
                  <span>0%</span>
                  <span>50%</span>
                  <span>100%</span>
                </span>
              </th>
              <th scope="col">Open</th>
              <th scope="col">To confirm</th>
              <th scope="col">Status and trend</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((v) => (
              <tr key={v.place.id}>
                <th scope="row">
                  <a href={`#/location/${encodeURIComponent(v.place.id)}`}>{v.place.name}</a>
                  <span className="quiet">{v.place.region}</span>
                </th>
                <td data-label="Checked">
                  {v.items.length} texts
                  <span className="quiet">{v.words} words</span>
                </td>
                <td data-label="Texts with a violation" className="wide">
                  <Range now={v.share} before={v.earlier} />
                </td>
                <td data-label="Open">{v.openCases}</td>
                <td data-label="To confirm">{v.toConfirm}</td>
                <td data-label="Status and trend" className={`status-cell ${v.status}`}>
                  <strong>{STATUS[v.status]}</strong>
                  {v.items.length > 0 && <span className="quiet">{TREND[v.trend]}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="nothing">No location matches these filters.</p>}
      </div>
      <StatusRuleBox data={data} />
      {data.decided > 0 && (
        <p>
          You recorded decisions in this browser.{" "}
          <button type="button" className="plain" onClick={data.forget}>
            Forget them
          </button>
        </p>
      )}

      <section className="limits">
        <h2>What it cannot see</h2>
        <ul className="plain-list">
          <li>Only text. Logos, photos, colours and shop visits are not checked.</li>
          <li>
            Social networks are not read. Export the posts, or list public web pages for the command
            line.
          </li>
          <li>
            It never sends a message, never sets a penalty and never confirms what a model found.
          </li>
        </ul>
      </section>
    </>
  );
}
