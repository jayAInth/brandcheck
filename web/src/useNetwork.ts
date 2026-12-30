import { useCallback, useMemo, useState } from "react";
import { months, network } from "./data";
import { readContent, type RowProblem } from "./engine/csv";
import {
  type CaseEvent,
  checkPeriod,
  type Item,
  type Location,
  type LocationView,
  type Period,
  type StatusRule,
  viewLocation,
} from "./engine/network";

const STORE = "brandcheck-decisions";

interface Source {
  /** null for the demo network. */
  file: string | null;
  places: Location[];
  now: Period;
  earlier: Period | null;
  today: string;
  problems: RowProblem[];
  older: number;
}

const DEMO: Source = {
  file: null,
  places: network.locations,
  now: months.at(-1)!,
  earlier: months.at(-2) ?? null,
  today: months.at(-1)!.to,
  problems: [],
  older: 0,
};

type Events = Record<string, CaseEvent[]>;

/** Splits a file by calendar month: the latest one is shown, the one before is the comparison. */
export function sourceFrom(file: string, raw: string, today: string): Source {
  const { items, problems } = readContent(raw, network.channels);
  if (!items.length) throw new Error("No row in this file can be checked.");
  const known = new Map(network.locations.map((p) => [p.id, p]));
  const places = [...new Set(items.map((i) => i.location))].map(
    (id): Location =>
      known.get(id) ?? {
        id,
        name: id,
        region: "not in the demo network",
        lang: "en",
        channels: [],
        legal_name: "",
        street: "",
        postcode: "",
        city: "",
        phones: [],
        emails: [],
        stretches: [{ until: null, off: [], rules: [] }],
        unknown: true,
      },
  );
  const named = [...new Set(items.map((i) => i.date.slice(0, 7)))].sort();
  const period = (month: string): Period => {
    const mine = items.filter((i: Item) => i.date.startsWith(month));
    const days = mine.map((i) => i.date).sort();
    return { from: days[0]!, to: days.at(-1)!, items: mine, modelFindings: [] };
  };
  const last = named.at(-1)!;
  const before = named.at(-2);
  return {
    file,
    places,
    now: period(last),
    earlier: before ? period(before) : null,
    today,
    problems,
    older: items.filter((i) => i.date.slice(0, 7) < (before ?? last)).length,
  };
}

function load(): Events {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "{}") as Events;
  } catch {
    return {};
  }
}

export function useNetwork() {
  const [source, setSource] = useState<Source>(DEMO);
  const [events, setEvents] = useState<Events>(load);
  const [rule, setRule] = useState<StatusRule>(network.settings.status);

  const rounds = useMemo(() => {
    const round = (period: Period) => ({
      period,
      checked: checkPeriod(period, source.places, network),
    });
    return { now: round(source.now), earlier: source.earlier && round(source.earlier) };
  }, [source]);

  const views = useMemo(
    () =>
      source.places.map((p): LocationView =>
        viewLocation(p, rounds.now, rounds.earlier, events, source.today, network, rule),
      ),
    [source, rounds, events, rule],
  );

  const change = (next: Events, keep: boolean) => {
    setEvents(next);
    if (!keep) return;
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      // Private windows may refuse. The decisions then last until the tab is closed.
    }
  };

  return {
    source,
    views,
    rule,
    setRule,
    decided: Object.keys(events).length,
    decide(key: string, event: CaseEvent) {
      change({ ...events, [key]: [...(events[key] ?? []), event] }, source.file === null);
    },
    forget: () => change({}, true),
    openFile: useCallback(async (file: File) => {
      const raw = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      const next = sourceFrom(file.name, raw, new Date().toISOString().slice(0, 10));
      setSource(next);
      setEvents({});
    }, []),
    openDemo() {
      setSource(DEMO);
      setEvents(load());
    },
  };
}

export type NetworkData = ReturnType<typeof useNetwork>;
