"use client";
/** The set-up lives in this browser only. Your own and the example never mix. */
import { useSyncExternalStore } from "react";
import { EXAMPLE_TODAY } from "./limits";
import { say, type T } from "./words";
import type { Lang } from "@/engine/types";
import { emptyWork, type Work } from "./work";

type Which = "own" | "example";
export type Theme = "light" | "dark" | "system";
interface State {
  /** False until the browser storage was read. The server cannot know what is in it. */
  ready: boolean;
  lang: Lang;
  theme: Theme;
  which: Which;
  own: Work;
  example: Work | null;
  /** The browser refused to keep the set-up, for example because it is full or private. */
  unsaved: boolean;
  /** What the last removal took away, so that it can come back. */
  undo: { label: string; which: Which; work: Work } | null;
}

const KEY = "brandcheck:";
const start: State = {
  ready: false,
  lang: "en",
  theme: "system",
  which: "own",
  own: emptyWork(),
  example: null,
  unsaved: false,
  undo: null,
};
let state = start;
const listeners = new Set<() => void>();

function read<V>(key: string): V | null {
  try {
    return JSON.parse(localStorage.getItem(KEY + key) ?? "null") as V | null;
  } catch {
    return null;
  }
}
function keep(key: string, value: unknown): boolean {
  try {
    if (value === null) localStorage.removeItem(KEY + key);
    else localStorage.setItem(KEY + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function set(change: Partial<State>) {
  state = { ...state, ...change };
  document.documentElement.lang = state.lang;
  document.documentElement.dataset.theme = state.theme;
  for (const f of listeners) f();
}

/** A set-up that an older version saved in another shape must not break the page. */
const usable = (w: Work | null): Work | null =>
  w && Array.isArray(w.network?.brand?.rules) && Array.isArray(w.texts) ? w : null;

function load() {
  const example = usable(read<Work>("example"));

  set({
    ready: true,
    lang: read<Lang>("lang") === "de" ? "de" : "en",
    theme: (["light", "dark"] as const).find((x) => x === read("theme")) ?? "system",
    own: usable(read<Work>("own")) ?? emptyWork(),
    example,
    which: example && read("which") === "example" ? "example" : "own",
  });
}

function subscribe(f: () => void) {
  if (!listeners.size && !state.ready) {
    load();
    // Another tab changed the set-up: show that one, or this tab would overwrite it.
    window.addEventListener("storage", (e) => e.key?.startsWith(KEY) && load());
  }
  listeners.add(f);
  return () => void listeners.delete(f);
}

export const setLang = (lang: Lang) => {
  keep("lang", lang);
  set({ lang });
};

export const setTheme = (theme: Theme) => {
  keep("theme", theme === "system" ? null : theme);
  set({ theme });
};

/** Changes the open set-up. With a label, the change can be undone. */
export function change(f: (w: Work) => Work, undoLabel?: string) {
  const { which } = state;
  const before = state[which]!;
  const work = f(before);
  const undo = undoLabel ? { label: undoLabel, which, work: before } : null;
  set({ [which]: work, unsaved: !keep(which, work), undo });
}

export function undo() {
  if (!state.undo) return;
  const { which, work } = state.undo;
  set({ [which]: work, unsaved: !keep(which, work), undo: null });
}
export const forgetUndo = () => set({ undo: null });

export async function openExample() {
  const { exampleWork } = await import("./example");
  const example = exampleWork();
  keep("example", example);
  keep("which", "example");
  set({ example, which: "example", undo: null });
}
export function openOwn() {
  keep("which", null);
  keep("example", null);
  set({ which: "own", example: null, undo: null });
}

export function useStore() {
  const s = useSyncExternalStore(
    subscribe,
    () => state,
    () => start,
  );
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return {
    ...s,
    work: s[s.which] ?? s.own,
    isExample: s.which === "example",
    // The example ends on a fixed day. Its deadlines would otherwise all be over.
    today: s.which === "example" ? EXAMPLE_TODAY : local.toISOString().slice(0, 10),
    t: say(s.lang),
  };
}
export function useT(): { t: T; lang: Lang } {
  const { t, lang } = useStore();
  return { t, lang };
}

/** The form of the quick check, so that a reload loses nothing. */
export const readQuick = <V>() => read<V>("quick");
export const keepQuick = (v: unknown) => keep("quick", v);
export const deleteEverything = () => {
  for (const k of ["own", "example", "which", "quick", "lang", "theme"]) keep(k, null);
  set({ ...start, ready: true });
};
