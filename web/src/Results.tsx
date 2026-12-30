import { examples, network, networkResults, results } from "./data";

const NAMES: Record<string, string> = {
  banned_terms: "Words to avoid",
  naming: "Product names",
  required_text: "Required notes",
  sentence_length: "Sentence length",
  address: "du or Sie",
  character_limit: "Exclamation marks",
  judgement: "Tone and framing",
};

interface Score {
  expected: number;
  found: number;
  false_alarms: number;
  precision: number | null;
  recall: number | null;
}

const percent = (n: number | null) => (n === null ? "" : `${Math.round(n * 100)}%`);

function Row({ name, all, held, sum }: { name: string; all: Score; held: Score; sum?: boolean }) {
  return (
    <tr className={sum ? "sum" : ""}>
      <th scope="row">{name}</th>
      <td>
        {held.found} of {held.expected}
      </td>
      <td>{held.false_alarms}</td>
      <td>{percent(held.precision)}</td>
      <td>{percent(held.recall)}</td>
      <td>
        {all.found} of {all.expected}
      </td>
      <td>{all.false_alarms}</td>
    </tr>
  );
}

export function Results() {
  const { check, suggested_edits: edits, ready_made_fixes: fixes, models, recorded_on } = results;
  const held = check.heldout.by_type as Record<string, Score>;
  const all = check.all.by_type as Record<string, Score>;
  const failed = edits.cases.filter((c) => !c.audit?.violation_gone);
  return (
    <section id="results">
      <h2>Single texts, two brands</h2>
      <p>
        {check.all.texts} synthetic texts: {check.all.texts - check.all.clean.texts} with planted
        violations and {check.all.clean.texts} clean ones. The author of the rules also wrote the
        texts and their labels, before the first run. Half of them were held out while the prompts
        were adjusted. The numbers are small, so read them as a check of the method, not as a
        promise for your texts.
      </p>
      <div className="scroll" tabIndex={0} role="group" aria-label="Results table">
        <table>
          <caption>
            {models.find_violations.join(", ")}, {recorded_on.join(", ")}. The first four columns
            are the held-out half, the last two are all texts.
          </caption>
          <thead>
            <tr>
              <th scope="col">Rule type</th>
              <th scope="col">Found</th>
              <th scope="col">False alarms</th>
              <th scope="col">Precision</th>
              <th scope="col">Recall</th>
              <th scope="col">Found, all</th>
              <th scope="col">False alarms, all</th>
            </tr>
          </thead>
          <tbody>
            {Object.keys(NAMES)
              .filter((k) => k !== "judgement" && all[k])
              .map((k) => (
                <Row key={k} name={NAMES[k]!} all={all[k]!} held={held[k]!} />
              ))}
            <Row
              sum
              name="All rules matched by code"
              all={check.all.deterministic}
              held={check.heldout.deterministic}
            />
            <Row
              sum
              name="Tone and framing, by the model"
              all={check.all.judgement}
              held={check.heldout.judgement}
            />
          </tbody>
        </table>
      </div>

      <div className="two">
        <div>
          <h3>Where it was wrong</h3>
          <ul className="plain-list">
            <li>
              {check.all.clean.with_false_alarm} of {check.all.clean.texts} clean texts got a false
              alarm. Three said the required note in other words, one quoted a banned word instead
              of using it.
            </li>
            <li>
              Two texts used “Sie” only at the start of a sentence. German cannot tell it from
              “they” there, so the rule stays silent.
            </li>
            <li>
              All {check.all.judgement.false_alarms} false alarms of the model named
              “no-playing-down” for a guarantee that another rule already covers.
            </li>
            <li>
              Two missed name spellings in the held-out half were fixed after the first run, so the
              name row is no longer a blind test.
            </li>
          </ul>
        </div>
        <div>
          <h3>Did the edits help?</h3>
          <ul className="plain-list">
            <li>
              Fixes without a model: {fixes.edits} accepted, {fixes.still_broken} left the violation
              in place, {fixes.listed_facts_missing} of {fixes.listed_facts} listed facts lost.
            </li>
            <li>
              Model rewrites on {edits.texts} held-out texts: {edits.audit_violation_gone} texts
              were fully repaired, {edits.texts - edits.audit_violation_gone} were not. No listed
              fact was lost ({edits.listed_facts} checked). {models.audit_edits.join(", ")} judged
              the results.
            </li>
            {failed.map((c) => (
              <li key={c.id}>
                Not repaired, {c.id}:{" "}
                {c.audit?.reason ?? "no edit passed the checks, so none was offered."}
                {examples.some((e) => e.id === c.id) &&
                  " It is one of the examples under “One text”."}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function NetworkResults() {
  const {
    code,
    model,
    by_location: places,
    texts,
    different_texts,
    models,
    recorded_on,
  } = networkResults;
  const names = new Map(network.locations.map((p) => [p.id, p.name]));
  return (
    <section>
      <h2>The network with 12 locations</h2>
      <p>
        {texts} synthetic texts from two months, {different_texts} of them different. The texts and
        their known mistakes were written before the network rules. Two small rule changes after the
        first run did not change these numbers. The same person wrote both, so real texts will be
        harder. Tone and framing: {models.join(", ")}, {recorded_on.join(", ")}.
      </p>
      <div className="scroll" tabIndex={0} role="group" aria-label="Results by location">
        <table>
          <thead>
            <tr>
              <th scope="col">Location</th>
              <th scope="col">Texts</th>
              <th scope="col">Found by code</th>
              <th scope="col">False alarms</th>
              <th scope="col">Found by the model</th>
              <th scope="col">False alarms</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(places).map(([id, p]) => (
              <tr key={id}>
                <th scope="row">{names.get(id)}</th>
                <td>{p.texts}</td>
                <td>
                  {p.code.expected ? `${p.code.found} of ${p.code.expected}` : "none planted"}
                </td>
                <td>{p.code.false_alarms}</td>
                <td>
                  {p.model.expected ? `${p.model.found} of ${p.model.expected}` : "none planted"}
                </td>
                <td>{p.model.false_alarms}</td>
              </tr>
            ))}
            <tr className="sum">
              <th scope="row">All</th>
              <td>{texts}</td>
              <td>
                {code.found} of {code.expected}
              </td>
              <td>{code.false_alarms}</td>
              <td>
                {model.found} of {model.expected}
              </td>
              <td>{model.false_alarms}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <h3>Where it was wrong</h3>
      <ul className="plain-list">
        {[...code.mistakes, ...model.mistakes].map((m) => (
          <li key={m.item}>
            {names.get(m.item.split("-")[0]!)},{" "}
            {m.missed.length ? `missed ${m.missed.join(", ")}` : "false alarm "}
            {m.false_alarms.map((f) => `for “${f.quote}”`).join(", ")}: {m.note}
          </li>
        ))}
      </ul>
    </section>
  );
}
