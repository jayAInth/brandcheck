/** What people type into the forms: rules, locations, texts, and the file they save. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { matchItem } from "../src/engine/franchise";
import { matchRules, term } from "../src/engine/matcher";
import type { Network, Rule } from "../src/engine/types";
import { exampleWork } from "../src/setup/example";
import {
  checkText,
  findAll,
  groupOf,
  MAX_BATCH_CHARS,
  overviewOf,
  planTone,
  repaired,
  safeRewrite,
} from "../src/setup/results";
import {
  amount,
  build,
  type Draft,
  draftOf,
  dropRule,
  newDraft,
  putOffer,
  putRule,
  template,
} from "../src/setup/rules";
import { network as networkSchema } from "../src/setup/schema";
import { guess, LOCATION_FIELDS, readLocations, readTexts, TEXT_FIELDS } from "../src/setup/table";
import { describe as inWords, KINDS, type Kind, say } from "../src/setup/words";
import {
  addLocations,
  addTexts,
  blankLocation,
  dropTexts,
  emptyWork,
  exportWork,
  freeId,
  importWork,
  removeLocation,
  rename,
  setNetwork,
  slug,
  type Work,
} from "../src/setup/work";

const en = say("en");
const fixture = (name: string) => new URL(`../../fixtures/${name}`, import.meta.url);
const TODAY = "2026-11-20";

function made(d: Partial<Draft> & { kind: Kind }, n: Network) {
  const result = build({ ...newDraft(d.kind, en), ...d }, n, en);
  if (!("rule" in result)) throw new Error(JSON.stringify(result.errors));
  return result.rule;
}
const withRules = (w: Work, ...drafts: (Partial<Draft> & { kind: Kind })[]): Work =>
  drafts.reduce((all, d) => setNetwork(all, putRule(all.network, made(d, all.network))), w);

/** A small company, set up only through the functions behind the forms. */
function company(): Work {
  let w = rename(emptyWork(), "Müller & Töchter");
  w = addLocations(
    w,
    [
      {
        name: "Köln-Süd",
        street: "Musterweg 3a",
        postcode: "50678",
        city: "Köln",
        phones: ["0221 5550100"],
        emails: ["sued@mueller.example"],
        legal_name: "Muster GmbH",
      },
      { name: "London", phones: ["+44 20 7946 0000"], postcode: "SW1A 1AA", lang: "en" },
      { name: "Bonn" },
    ],
    "de",
  );
  w = withRules(
    w,
    {
      kind: "banned_terms",
      terms: [
        { term: "gratis", use: "ohne Aufpreis" },
        { term: "einzigartig*", use: "" },
        { term: "🔥", use: "" },
      ],
      allow: "gratis Parkplatz",
    },
    { kind: "naming", names: "Müller & Töchter\nKaffeeZeit" },
    { kind: "required_text", when: "Rabatt", notes: "Nicht mit anderen Aktionen kombinierbar." },
    { kind: "address", form: "Sie" },
    { kind: "sentence_length", maxWords: "12", adjustable: true },
    { kind: "character_limit", max: "1" },
    { kind: "contact" },
    { kind: "location_name" },
    { kind: "required_details" },
    { kind: "offers", priceWords: "Kaffee" },
    { kind: "judgement", tone: "Do not talk down other coffee shops." },
  );
  const offer = {
    id: null,
    name: "Winterkaffee",
    terms: "",
    prices: "4,90",
    discounts: "",
    from: "2026-11-01",
    to: "2026-11-15",
    locations: ["koeln-sued"],
  };
  const { network } = putOffer(w.network, offer, en);
  w = setNetwork(w, network!);
  const set = {
    max_words: 30,
    max: null,
    any_of: null,
    allow_in: null,
    severity: null,
    off: false,
  };
  const exception = {
    rule: "sentence-length",
    set,
    reason: "Legal text.",
    approved_by: "Kim",
    until: null,
  };
  w = setNetwork(w, {
    changes: [{ for: { region: null, location: "bonn" }, add: [], adjust: [exception] }],
  });
  const long =
    "Wir haben am Sonntag und am Montag für alle Gäste aus der Stadt und dem Umland geöffnet.";
  return addTexts(
    w,
    [
      {
        location: "koeln-sued",
        channel: "social",
        date: "2026-11-10",
        text: "Gratis Kaffee! Und ein einzigartiges Stück Kuchen 🔥 für dich!! Ruf an: 0221 5550199",
      },
      {
        location: "koeln-sued",
        channel: "imprint",
        date: "2026-11-10",
        text: "Muster GmbH, Musterweg 3a, 50678 Köln, sued@mueller.example",
      },
      {
        location: "koeln-sued",
        channel: "offer",
        date: "2026-11-20",
        text: "Winterkaffee für 4,90 € bei müller & töchter.",
      },
      {
        location: "koeln-sued",
        channel: "offer",
        date: "2026-11-12",
        text: "Winterkaffee für 5,90 €. Der gratis Parkplatz ist hinten. 10 % Rabatt auf alles.",
      },
      {
        location: "london",
        channel: "social",
        date: "2026-11-12",
        text: "Winterkaffee is here. Call 020 7946 0000 or +44 20 7946 0001. Coffee 3 €, Kaffee 3 €.",
      },
      { location: "bonn", channel: "website", date: "2026-11-12", text: long },
      {
        location: "koeln-sued",
        channel: "website",
        date: "2026-11-12",
        text: `${long} Die koeln süd ist nah. Köln Süd auch.`,
      },
    ],
    TODAY,
  ).work;
}

/** Compares with the saved file. `UPDATE_FIXTURES=1 npm test` writes it anew. */
function same(name: string, content: string) {
  if (process.env.UPDATE_FIXTURES || !existsSync(fixture(name)))
    writeFileSync(fixture(name), content);
  expect(content).toBe(readFileSync(fixture(name), "utf8"));
}

describe("a set-up made in the forms", () => {
  it("is the file that tests/test_setup_file.py reads, with the same findings", () => {
    const w = company();
    same("site-setup.json", exportWork(w));
    const places = new Map(w.network.locations.map((p) => [p.id, p]));
    const found = Object.fromEntries(
      w.texts.map((t) => [
        t.id,
        matchItem(t.text, t.lang, t.date, t.channel, places.get(t.location)!, w.network).map(
          (f) => [f.rule_id, f.quote, f.message],
        ),
      ]),
    );
    same("site-findings.json", `${JSON.stringify(found, null, 1)}\n`);
    // Every kind of exact rule has to be in there, or the comparison says little.
    const kinds = new Set(findAll(w).map((f) => f.rule_type));
    const exact = Object.keys(KINDS).filter((k) => k !== "judgement" && k !== "location_name");
    expect([...kinds].sort()).toEqual(exact.sort());
  });

  it("survives saving and opening", async () => {
    const w = company();
    expect(await importWork(exportWork(w))).toEqual(w);
  });

  it("the example survives it too, with its saved tone answers", async () => {
    const w = exampleWork();
    const back = await importWork(exportWork(w));
    expect(back.network).toEqual(w.network);
    expect(findAll(back)).toEqual(findAll(w));
    expect(Object.values(back.tone).flatMap((r) => r.findings).length).toBeGreaterThan(5);
  });

  it("opens the YAML brand file of the command line", async () => {
    const raw = readFileSync(new URL("../../brands/wendelrad.yml", import.meta.url), "utf8");
    const w = await importWork(raw);
    expect(w.network.brand.rules).toHaveLength(13);
  });

  it.each([
    ["not json", "{"],
    ["a list", "[]"],
    ["a word", "hello"],
    ["a network that points to another file", "brand: ../a.yml\nid: x"],
    ["a text of an unknown location", exportWork({ ...company(), network: emptyWork().network })],
  ])("refuses %s and says why", async (_, raw) => {
    await expect(importWork(raw)).rejects.toMatchObject({ problems: [expect.any(String)] });
  });

  it("drops a saved tone quote that is not in the text", async () => {
    const w = exampleWork();
    const [id, read] = Object.entries(w.tone).find(([, r]) => r.findings.length)!;
    const moved = { ...read, findings: read.findings.map((f) => ({ ...f, quote: "made up" })) };
    const back = await importWork(exportWork({ ...w, tone: { [id]: moved } }));
    expect(back.tone[id]!.findings).toEqual([]);
  });
});

describe("same verdict as Python on set-up files", () => {
  const { base, cases } = JSON.parse(readFileSync(fixture("setups.json"), "utf8"));
  type Case = { name: string; valid: boolean; path: string[]; value: unknown };
  it.each((cases as Case[]).map((c) => [c.name, c] as const))("%s", (_, c) => {
    const data = structuredClone(base);
    if (c.path.length) {
      const place = c.path.slice(0, -1).reduce((at, key) => at[key], data);
      place[c.path.at(-1)!] = c.value;
    }
    expect(networkSchema.safeParse(data).success).toBe(c.valid);
  });
});

describe("rules from forms", () => {
  it("every kind can be opened again and saved unchanged", () => {
    const { network: n } = company();
    for (const r of [...n.brand.rules, ...n.rules]) {
      const again = build(draftOf(r, en), n, en);
      expect(again).toEqual({ rule: r });
      expect(inWords(r, n, en)).not.toBe("");
      expect(inWords(r, n, say("de"))).not.toBe("");
    }
  });

  it.each<[Partial<Draft> & { kind: Kind }, keyof Draft]>([
    [{ kind: "banned_terms" }, "terms"],
    [{ kind: "banned_terms", terms: [{ term: "**", use: "" }] }, "terms"],
    [{ kind: "naming", names: " , " }, "names"],
    [{ kind: "naming", names: "-" }, "names"],
    [{ kind: "required_text", when: "Rabatt" }, "notes"],
    [{ kind: "sentence_length", maxWords: "many" }, "maxWords"],
    [{ kind: "character_limit", max: "-1" }, "max"],
    [{ kind: "judgement", tone: "nice" }, "tone"],
    [{ kind: "required_details", details: [] }, "details"],
    [{ kind: "contact", why: " " }, "why"],
  ])("%j names the field that is wrong", (d, field) => {
    const result = build({ ...newDraft(d.kind, en), ...d }, emptyWork().network, en);
    expect("errors" in result && Object.keys(result.errors)).toEqual([field]);
  });

  it("gives a second rule of a kind its own id", () => {
    const w = withRules(emptyWork(), { kind: "sentence_length" }, { kind: "sentence_length" });
    expect(w.network.brand.rules.map((r) => r.id)).toEqual([
      "sentence-length",
      "sentence-length-2",
    ]);
  });

  it("a rule that stops being adjustable loses its exceptions, and so does a removed one", () => {
    const { network: n } = company();
    const rule = n.brand.rules.find((r) => r.id === "sentence-length")!;
    expect(putRule(n, rule).changes).toHaveLength(1);
    expect(putRule(n, { ...rule, adjustable: false }).changes).toHaveLength(0);
    expect(dropRule(n, rule.id).changes).toHaveLength(0);
    expect(dropRule(n, "offers").offers).toHaveLength(0);
  });

  it("the starting rules are valid in both languages", () => {
    for (const l of ["en", "de"] as const) {
      const n = template(emptyWork().network, say(l), l);
      expect(n.brand.rules.length + n.rules.length).toBe(5);
      expect(networkSchema.safeParse(n).success).toBe(true);
    }
  });

  it("a draft from a guide is not applied before a person accepts it", () => {
    const { rules } = withRules(emptyWork(), {
      kind: "banned_terms",
      terms: [{ term: "gratis", use: "" }],
    }).network.brand;
    const brand = (status: "draft" | "approved") => ({
      ...emptyWork().network.brand,
      rules: [{ ...rules[0]!, approval: { status } }] as Rule[],
    });
    expect(matchRules("gratis", brand("draft"), "de")).toHaveLength(0);
    expect(matchRules("gratis", brand("approved"), "de")).toHaveLength(1);
  });

  it("reads prices as people write them", () => {
    expect(
      ["89", "89,90", "89.9 €", "1.299,00", "1 299", "15 %", "0", "-3", "a"].map(amount),
    ).toEqual([89, 89.9, 89.9, 1299, 1299, 15, null, null, null]);
  });
});

describe("words from people never become a dangerous pattern", () => {
  const nasty = [
    "(a+)+$",
    "[",
    "\\",
    "a{1,99999}",
    ".*",
    "(?=x)",
    "$^",
    "a|b",
    "*a*",
    "((((",
    "\\u{110000}",
    "a-b/c",
    "+",
    "?",
    "a".repeat(500),
  ];
  it.each(nasty)("%s is matched as it is written", (value) => {
    const text = `x ${value.replace(/\*+$/, "")} y`;
    expect([...text.matchAll(term(value))].length).toBeGreaterThan(0);
    expect([...`${"b ".repeat(20)}`.matchAll(term(value))]).toHaveLength(0);
  });
  // 20,000 repeated characters take about a second. The generous limit is for busy computers:
  // a pattern that explodes would not finish at all.
  it("does not explode on long and repetitive text", { timeout: 120_000 }, () => {
    const terms = [...nasty, "aaaa aaaa aaaa*"].map((t) => ({ term: t, use: "" }));
    const w = withRules(
      emptyWork(),
      { kind: "banned_terms", terms },
      { kind: "naming", names: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaab" },
      { kind: "contact" },
      { kind: "sentence_length" },
    );
    const place = { ...blankLocation("a", "A", "de"), phones: ["040 1"], emails: ["a@b.example"] };
    for (const piece of ["a", "a ", "a-", "a.", "0 ", "@a", "!"]) {
      const start = performance.now();
      checkText(piece.repeat(20_000 / piece.length), "de", TODAY, "social", place, w.network);
      expect(performance.now() - start, piece).toBeLessThan(15_000);
    }
  });
});

describe("locations and texts", () => {
  it("makes readable ids", () => {
    expect([slug("Café Köln-Süd (Nr. 3)"), slug("Straße"), slug("!!!")]).toEqual([
      "cafe-koeln-sued-nr-3",
      "strasse",
      "",
    ]);
    expect(freeId("Kiel", ["kiel", "kiel-2"])).toBe("kiel-3");
    expect(freeId("東京", [], "location")).toBe("location");
  });

  it("finds columns by their usual names", () => {
    expect(guess(["Filiale", "PLZ", "Ort", "Telefon", "E-Mail"], LOCATION_FIELDS)).toMatchObject({
      name: 0,
      postcode: 1,
      city: 2,
      phone: 3,
      email: 4,
      street: -1,
    });
    expect(guess(["Post ID", "Post", "Date published", "Standort"], TEXT_FIELDS)).toMatchObject({
      text: 1,
      date: 2,
      location: 3,
      channel: -1,
    });
  });

  it("updates a location that is there and keeps what the new row does not say", () => {
    let w = addLocations(emptyWork(), [{ name: "Kiel", phones: ["1"], city: "Kiel" }], "de");
    w = addLocations(w, [{ name: " kiel ", phones: ["2"], city: "" }], "de");
    expect(w.network.locations).toMatchObject([{ id: "kiel", phones: ["2"], city: "Kiel" }]);
  });

  it("reports every row it cannot use", () => {
    const rows = [
      ["Kiel", "Hallo", "03.11.2026", "Instagram"],
      ["Kiel", "", "", ""],
      ["Kiel", "x", "31.02.2026", ""],
      ["", "x", "", ""],
      ["Bonn", "x", "", ""],
    ];
    const w = addLocations(emptyWork(), [{ name: "Kiel" }], "de");
    const m = { location: 0, text: 1, date: 2, channel: 3, url: -1 };
    const read = readTexts(
      rows,
      m,
      2,
      w.network.locations,
      { location: "", date: TODAY, channel: "other" },
      en,
    );
    expect(read.texts.map((t) => [t.location, t.date, t.channel])).toEqual([
      ["kiel", "2026-11-03", "social"],
      ["Bonn", TODAY, "other"],
    ]);
    expect(read.unknown).toEqual(["Bonn"]);
    expect(read.problems).toEqual([
      { row: 3, problem: "no text" },
      { row: 4, problem: "not a date: 31.02.2026" },
      { row: 5, problem: "no location" },
    ]);
    expect(
      readLocations([["-"], ["Kiel"]], { ...guess(["name"], LOCATION_FIELDS) }, 2, en).problems,
    ).toHaveLength(1);
  });

  it("does not add the same text twice", () => {
    const row = { location: "kiel", channel: "social", date: TODAY, text: "Hallo" };
    const w = addLocations(emptyWork(), [{ name: "Kiel" }], "de");
    const once = addTexts(w, [row, row], TODAY);
    expect([once.work.texts.length, once.same]).toEqual([1, 1]);
    expect(
      addTexts(once.work, [{ ...row, text: "Neu" }], TODAY).work.texts.map((t) => t.id),
    ).toEqual(["t1", "t2"]);
  });

  it("writes to a location in the language of most of its texts", () => {
    const w = addLocations(emptyWork(), [{ name: "Kiel" }], "en");
    const row = { location: "kiel", channel: "social", date: TODAY };
    const one = addTexts(w, [{ ...row, text: "Wir haben für dich geöffnet" }], TODAY).work;
    expect(one.network.locations[0]!.lang).toBe("de");
    const more = ["we are open for you", "come to the shop and see it"].map((text) => ({
      ...row,
      text,
    }));
    expect(addTexts(one, more, TODAY).work.network.locations[0]!.lang).toBe("en");
  });

  it("removing a location or a text takes everything that belongs to it", () => {
    const w = { ...company(), decisions: { "t1|x|y|1": [], "t6|x|y|1": [] } };
    const gone = removeLocation(w, "koeln-sued");
    expect(gone.texts.every((t) => t.location !== "koeln-sued")).toBe(true);
    expect(Object.keys(gone.decisions)).toEqual(["t6|x|y|1"]);
    // An offer that was for this location only is not released for everybody else now.
    expect(gone.network.offers[0]!.only_for).toEqual({ regions: [], locations: [] });
    expect(networkSchema.safeParse(gone.network).success).toBe(true);
    expect(dropTexts(w, () => true).decisions).toEqual({});
  });
});

describe("tone", () => {
  it("plans small requests, never mixes languages, and reads nothing twice", () => {
    let w = withRules(addLocations(emptyWork(), [{ name: "A" }, { name: "B" }], "de"), {
      kind: "judgement",
      tone: "Do not mock anybody.",
    });
    const text = (i: number, length = 20) => `${i} und der die das `.padEnd(length, "x");
    w = addTexts(
      w,
      [
        ...Array.from({ length: 20 }, (_, i) => ({
          location: i % 2 ? "a" : "b",
          channel: "social",
          date: TODAY,
          text: text(i),
        })),
        { location: "a", channel: "social", date: TODAY, text: "this is for you and the others" },
        { location: "a", channel: "imprint", date: TODAY, text: text(98) },
        { location: "a", channel: "social", date: TODAY, text: text(99, MAX_BATCH_CHARS + 1) },
      ],
      TODAY,
    ).work;
    const plan = planTone(w, w.texts);
    expect([plan.read, plan.waiting, plan.tooLong]).toEqual([0, 21, 1]);
    expect(plan.batches.map((b) => [b.lang, b.texts.length])).toEqual([
      ["de", 8],
      ["de", 8],
      ["de", 4],
      ["en", 1],
    ]);
    const [first] = plan.batches;
    const read = { on: TODAY, rules: first!.key, findings: [] };
    w = { ...w, tone: Object.fromEntries(first!.texts.map((t) => [t.id, read])) };
    expect(planTone(w, w.texts)).toMatchObject({ read: 8, waiting: 13 });
    const changed = withRules(setNetwork(w, dropRule(w.network, w.network.brand.rules[0]!.id)), {
      kind: "judgement",
      tone: "Do not promise anything.",
    });
    expect(planTone(changed, w.texts)).toMatchObject({ read: 0, waiting: 21 });
  });

  it("without tone rules nothing waits", () => {
    expect(
      planTone({ ...exampleWork(), network: emptyWork().network, texts: [] }, []).batches,
    ).toEqual([]);
  });

  it("shows a new wording only if it breaks no exact rule", () => {
    const w = withRules(emptyWork(), {
      kind: "banned_terms",
      terms: [{ term: "gratis", use: "" }],
    });
    const check = (t: string) =>
      checkText(t, "de", TODAY, "social", blankLocation("a", "A", "de"), w.network);
    const f = {
      rule_id: "x",
      rule_type: "judgement",
      severity: "error",
      confidence: "high",
      start: 0,
      end: 4,
      quote: "Doof",
      message: "",
      fix: null,
    } as const;
    expect(safeRewrite("Doof ist das", { ...f, rewrite: "Gut" }, check)).toBe("Gut");
    expect(safeRewrite("Doof ist das", { ...f, rewrite: "Gratis" }, check)).toBeNull();
  });
});

describe("the overview keeps different answers apart", () => {
  const w = exampleWork();
  const views = overviewOf(w, findAll(w), "", "2026-12-01").views;
  const group = (id: string) => groupOf(views.find((v) => v.place.id === id)!);
  it("nothing checked, too little, nothing open, to confirm, to fix", () => {
    expect([group("wilhelmshaven"), group("husum"), group("luebeck"), group("kiel")]).toEqual([
      "nothing",
      "clear",
      "look",
      "fix",
    ]);
    const few = addTexts(
      addLocations(withRules(emptyWork(), { kind: "sentence_length" }), [{ name: "A" }], "de"),
      [{ location: "a", channel: "social", date: TODAY, text: "Hallo" }],
      TODAY,
    ).work;
    expect(groupOf(overviewOf(few, findAll(few), "", TODAY).views[0]!)).toBe("little");
  });
  it("a tone finding counts only after a person confirmed it", () => {
    const c = views.find((v) => v.place.id === "luebeck")!.cases[0]!;
    const before = views.find((v) => v.place.id === "luebeck")!.share!.hits;
    const decided = {
      ...w,
      decisions: { [c.key]: [{ on: "2026-12-01", action: "confirm" as const, by: "website" }] },
    };
    const after = overviewOf(decided, findAll(decided), "", "2026-12-01").views.find(
      (v) => v.place.id === "luebeck",
    )!;
    expect([before, after.share!.hits]).toEqual([0, 1]);
  });
  it("compares a month with the one before", () => {
    const o = overviewOf(w, findAll(w), "2026-11", "2026-12-01");
    expect(o.earlier).toBe("2026-10");
    expect(o.views.find((v) => v.place.id === "flensburg")!.trend).toBe("fewer");
  });
});

it("puts fixes into a text and leaves alone what overlaps", () => {
  const f = (start: number, end: number, replacement: string) =>
    ({ fix: { start, end, replacement }, start, end }) as never;
  expect(repaired("abc def", [f(4, 7, "DEF"), f(0, 3, "ABC"), f(1, 5, "?")])).toEqual({
    text: "ABC DEF",
    fixes: 2,
  });
});
