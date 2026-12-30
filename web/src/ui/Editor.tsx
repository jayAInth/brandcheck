"use client";
/** A plain text field with lines under the words, drawn on a copy of the text behind it. */
import { type MouseEvent, type ReactNode, type Ref, useMemo, useState } from "react";
import type { Lang } from "@/engine/types";
import type { Remark } from "@/setup/quick";
import { familyOf, heaviest, pieces } from "./findings";

export function Editor({
  text,
  lang,
  remarks,
  active,
  onChange,
  onPick,
  label,
  placeholder,
  invalid,
  describedBy,
  ref,
  children,
}: {
  text: string;
  lang: Lang;
  remarks: Remark[];
  active: string | null;
  onChange: (text: string) => void;
  /** The cursor went into marked words. `click` is false for the keyboard. */
  onPick: (key: string, click: boolean) => void;
  label: string;
  placeholder: string;
  invalid?: boolean;
  describedBy?: string;
  ref: Ref<HTMLTextAreaElement>;
  children?: ReactNode;
}) {
  const [over, setOver] = useState<string | null>(null);
  const cut = useMemo(() => pieces(text, remarks), [text, remarks]);
  const at = (position: number) =>
    remarks.filter((r) => r.start <= position && r.end >= position && r.end > r.start).at(-1);
  const pick = (el: HTMLTextAreaElement, click: boolean) => {
    if (el.selectionStart !== el.selectionEnd) return;
    const found = at(el.selectionStart);
    if (found) onPick(found.key, click);
  };
  const hover = (e: MouseEvent) => {
    const mark = document
      .elementsFromPoint(e.clientX, e.clientY)
      .find((x) => x instanceof HTMLElement && x.tagName === "MARK") as HTMLElement | undefined;
    const key = mark?.dataset.key ?? null;
    if (key !== over) setOver(key);
  };
  return (
    <div className="paper">
      <div className={text ? "leaf" : "leaf blank"}>
        <div className="ink" aria-hidden="true">
          {cut.map(({ start, words, here }) => {
            if (!here.length) return <span key={start}>{words}</span>;
            const mine = here.map((k) => remarks[k]!);
            const on = mine.find((r) => r.key === active) ?? mine.find((r) => r.key === over);
            const top = on ?? heaviest(mine);
            return (
              <mark
                key={start}
                className={`${familyOf(top)}${on ? (on.key === active ? " active" : " over") : ""}`}
                data-key={(on ?? mine.at(-1)!).key}
              >
                {words}
              </mark>
            );
          })}
          {"\n"}
        </div>
        <textarea
          ref={ref}
          className={over ? "pointing" : undefined}
          value={text}
          lang={text ? lang : undefined}
          aria-label={label}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          placeholder={placeholder}
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
          onClick={(e) => pick(e.currentTarget, true)}
          onKeyUp={(e) => /^(Arrow|Home|End|Page)/.test(e.key) && pick(e.currentTarget, false)}
          onMouseMove={hover}
          onMouseLeave={() => setOver(null)}
        />
      </div>
      {children}
    </div>
  );
}
