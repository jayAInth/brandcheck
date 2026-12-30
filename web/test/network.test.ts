// @vitest-environment node
/** The browser has to agree with Python on findings, numbers, deadlines and messages. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { months, network } from "../src/data";
import { parseCsv, readContent } from "../src/engine/csv";
import { matchItem } from "../src/engine/franchise";
import {
  actionsFor,
  type CaseEvent,
  checkPeriod,
  draftMessage,
  share,
  statusOf,
  viewLocation,
} from "../src/engine/network";
import { convertFinding, toCodePoints } from "../src/engine/offsets";

const fixture = JSON.parse(
  readFileSync(new URL("../../fixtures/network.json", import.meta.url), "utf8"),
);
const places = new Map(network.locations.map((p) => [p.id, p]));

describe("same answer as Python", () => {
  it("for every text of every location", () => {
    expect(fixture.items.length).toBeGreaterThan(200);
    for (const i of fixture.items) {
      const found = matchItem(i.text, i.lang, i.date, i.channel, places.get(i.location)!, network)
        .map((f) => convertFinding(i.text, f, toCodePoints))
        .map((f) => [f.rule_id, f.start, f.end, f.message]);
      expect(found, `${i.location} ${i.date} ${i.text}`).toEqual(i.findings);
    }
  });

  it("for numbers, status, trend, deadlines and messages", () => {
    const rounds = months.map((m) => {
      const period = { ...m, modelFindings: [] };
      return { period, checked: checkPeriod(period, network.locations, network) };
    });
    for (const expected of fixture.locations) {
      const place = places.get(expected.id)!;
      const rule = network.settings.status;
      const view = viewLocation(place, rounds[1]!, rounds[0]!, {}, fixture.today, network, rule);
      expect({
        id: place.id,
        words: view.words,
        share: view.share,
        earlier_share: view.earlier,
        status: view.status,
        trend: view.trend,
        open_cases: view.openCases,
        overdue: view.cases.filter((c) => c.status.overdue).length,
        message_de: draftMessage(view, rounds[1]!.period, network, "de"),
        message_en: draftMessage(view, rounds[1]!.period, network, "en"),
      }).toEqual(expected);
    }
  });
});

describe("decisions", () => {
  const found: CaseEvent = { on: "2026-11-30", action: "found", by: "brandcheck" };
  const kim = (on: string, action: CaseEvent["action"], until?: string): CaseEvent => ({
    on,
    action,
    by: "Kim",
    reason: "x",
    ...(until && { until }),
  });

  it("keeps a model finding apart until a person confirms it", () => {
    const before = statusOf([found], true, 14, "2027-06-01");
    expect(before).toMatchObject({ needsConfirmation: true, answerBy: null, overdue: false });
    expect(actionsFor(before)).toEqual(["confirm", "withdraw"]);
    const after = statusOf([found, kim("2026-12-05", "confirm")], true, 14, "2026-12-06");
    expect(after).toMatchObject({ needsConfirmation: false, answerBy: "2026-12-19" });
  });

  it("stops the clock for a dispute and ends a waiver on its date", () => {
    const disputed = statusOf([found, kim("2026-12-01", "dispute")], false, 14, "2027-06-01");
    expect(disputed).toMatchObject({ state: "disputed", answerBy: null, overdue: false });
    const waived = [found, kim("2026-12-01", "waive", "2027-01-31")];
    expect(statusOf(waived, false, 14, "2027-01-31").state).toBe("waived");
    expect(statusOf(waived, false, 14, "2027-02-01")).toMatchObject({
      state: "open",
      answerBy: "2027-02-14",
    });
  });
});

it("shows how little a small sample says", () => {
  expect(share(0, 0)).toBeNull();
  expect(share(1, 10)).toEqual({ hits: 1, total: 10, low: 0.018, high: 0.404 });
});

describe("a visitor's own file", () => {
  it("reads quotes, line breaks, semicolons and a byte order mark", () => {
    expect(parseCsv('\uFEFFa;b\r\n"x;""y""\r\nz";2,5\r\n\r\n')).toEqual([
      ["a", "b"],
      ['x;"y"\r\nz', "2,5"],
    ]);
  });

  it("reports every row it cannot use", () => {
    const { items, problems } = readContent(
      [
        "id,location,channel,date,text",
        "a,shop-1,social,03.11.2026,Hallo du",
        "b,shop-1,radio,2026-11-03,x",
        "c,shop-1,social,2026-02-31,x",
        "d,shop-1,social,2026-11-03,",
        "a,shop-1,social,2026-11-03,x",
      ].join("\n"),
      network.channels,
    );
    expect(items.map((i) => [i.date, i.lang])).toEqual([["2026-11-03", "de"]]);
    expect(problems).toEqual([
      { row: 3, problem: "unknown channel radio" },
      { row: 4, problem: "not a date: 2026-02-31" },
      { row: 5, problem: "empty: text" },
      { row: 6, problem: "the id a was already used" },
    ]);
    expect(() => readContent("location,text\n", network.channels)).toThrow("channel, date");
  });
});
