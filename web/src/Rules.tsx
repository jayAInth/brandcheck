import type { Brand, DeterministicRule } from "./engine/types";

function describe(rule: DeterministicRule): string {
  switch (rule.type) {
    case "banned_terms":
      return `Avoid ${rule.terms
        .map((t) => (t.use ? `${t.term} (write ${t.use})` : t.term))
        .join(", ")}.`;
    case "required_text":
      return `If the text says ${rule.when.join(" or ")}, it also needs: “${rule.any_of[0]}”`;
    case "naming":
      return `Spell these names exactly: ${rule.names.join(", ")}.`;
    case "sentence_length":
      return `At most ${rule.max_words} words in a sentence.`;
    case "address":
      return `German texts say “${rule.form}”.`;
    case "character_limit":
      return rule.max === 0 ? `No “${rule.char}”.` : `At most ${rule.max} “${rule.char}” per text.`;
  }
}

export function Rules({ brand }: { brand: Brand }) {
  const code = brand.rules.filter((r): r is DeterministicRule => r.type !== "judgement");
  const read = brand.rules.filter((r) => r.type === "judgement");
  return (
    <section id="rules">
      <h2>
        {brand.name}’s rules, version {brand.version}
      </h2>
      <p>{brand.about} Every rule carries its reason, so a writer can disagree with it.</p>
      <div className="two">
        <div>
          <h3 className="code">Matched by code</h3>
          <dl>
            {code.map((r) => (
              <div key={r.id}>
                <dt>
                  <code>{r.id}</code>
                </dt>
                <dd>
                  {describe(r)} <span className="why">{r.why}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <h3 className="model">Read by a model</h3>
          <dl>
            {read.map((r) => (
              <div key={r.id}>
                <dt>
                  <code>{r.id}</code>
                </dt>
                <dd>
                  {r.rule} <span className="why">{r.why}</span>
                  <span className="cases">
                    Breaks it: <q>{r.breaks[0]}</q>
                  </span>
                  <span className="cases">
                    Fine: <q>{r.fine[0]}</q>
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
