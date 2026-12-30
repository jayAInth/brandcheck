"use client";
/** Paste from a spreadsheet or open a CSV file, then say which column is what. */
import { type ReactNode, useRef, useState } from "react";
import { decode, parseTable } from "@/engine/csv";
import { guess, hasHeader, type Match } from "@/setup/table";
import { useStore } from "@/setup/store";
import { MAX_FILE } from "@/setup/work";
import { Button } from "./kit";
import { Field } from "./parts";

export interface Table<F extends string> {
  rows: string[][];
  match: Match<F>;
  /** Row number of the first data row, as a spreadsheet shows it. */
  first: number;
}

export function TableInput<F extends string>({
  fields,
  names,
  required,
  hint,
  children,
}: {
  fields: Record<F, readonly string[]>;
  names: Record<F, string>;
  required: NoInfer<F>;
  hint: ReactNode;
  /** What to do with the table, once the required column is known. */
  children: (table: Table<F>) => ReactNode;
}) {
  const { t } = useStore();
  const [raw, setRaw] = useState("");
  const [all, setAll] = useState<string[][]>([]);
  const [match, setMatch] = useState<Match<F> | null>(null);
  const [header, setHeader] = useState(true);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const keys = Object.keys(fields) as F[];

  function read(text: string) {
    const rows = parseTable(text);
    if (!rows.length) {
      return setError(t("There is nothing in here yet.", "Hier steht noch nichts."));
    }
    const found = guess(rows[0]!, fields);
    const headed = hasHeader(found);
    setError("");
    setAll(rows);
    setHeader(headed);
    // Without headings only the first column can be guessed.
    setMatch(headed ? found : { ...found, [required]: 0 });
  }
  async function open(f: File) {
    if (f.size > MAX_FILE)
      return setError(t("The file is larger than 20 MB.", "Die Datei ist größer als 20 MB."));
    if (/\.(xlsx?|numbers|ods)$/i.test(f.name)) {
      return setError(
        t(
          "This is a spreadsheet file. Save it as CSV first, or copy the rows and paste them here.",
          "Das ist eine Tabellendatei. Speichern Sie sie als CSV, oder kopieren Sie die Zeilen und fügen Sie sie hier ein.",
        ),
      );
    }
    read(decode(await f.arrayBuffer()));
  }
  function reset() {
    setAll([]);
    setMatch(null);
    setRaw("");
  }

  if (!match) {
    return (
      <form
        noValidate
        className={over ? "drop over" : "drop"}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files[0];
          if (f) void open(f);
        }}
        onSubmit={(e) => {
          e.preventDefault();
          read(raw);
        }}
      >
        <Field
          label={t("Rows from your spreadsheet", "Zeilen aus Ihrer Tabelle")}
          hint={hint}
          error={error}
        >
          {(aria) => (
            <textarea {...aria} rows={5} value={raw} onChange={(e) => setRaw(e.target.value)} />
          )}
        </Field>
        <div className="actions">
          <Button type="submit">{t("Match the columns", "Spalten zuordnen")}</Button>
          <Button onClick={() => file.current?.click()}>
            {t("Open a CSV file", "CSV-Datei öffnen")}
          </Button>
          <input
            ref={file}
            type="file"
            hidden
            accept=".csv,.tsv,.txt,text/csv"
            aria-label={t("CSV file", "CSV-Datei")}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void open(f);
            }}
          />
        </div>
      </form>
    );
  }
  const width = Math.max(...all.slice(0, 50).map((r) => r.length));
  const rows = header ? all.slice(1) : all;
  const column = (i: number) => {
    const sample =
      rows
        .find((r) => r[i]?.trim())
        ?.[i]?.trim()
        .slice(0, 40) ?? "";
    const head = header ? all[0]![i]?.trim() : "";
    return head ? `${head}${sample && `: ${sample}`}` : `${i + 1}: ${sample}`;
  };
  return (
    <div className="match">
      <h3>{t("Which column is what?", "Welche Spalte ist was?")}</h3>
      <label className="tick">
        <input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} />
        {t("The first row holds headings", "Die erste Zeile enthält Überschriften")}
      </label>
      <div className="columns">
        {keys.map((k) => (
          <Field key={k} label={names[k]}>
            {(aria) => (
              <select
                {...aria}
                value={match[k]}
                onChange={(e) => setMatch({ ...match, [k]: Number(e.target.value) })}
              >
                <option value={-1}>{t("not in the table", "nicht in der Tabelle")}</option>
                {Array.from({ length: width }, (_, i) => (
                  <option key={i} value={i}>
                    {column(i)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ))}
      </div>
      {match[required] < 0 ? (
        <p className="error" role="alert">
          {t(
            `Choose the column for “${names[required]}”.`,
            `Wählen Sie die Spalte für „${names[required]}“.`,
          )}
        </p>
      ) : (
        children({ rows, match, first: header ? 2 : 1 })
      )}
      <Button look="plain" onClick={reset}>
        {t("Start over", "Von vorn")}
      </Button>
    </div>
  );
}

export function Skipped({ problems }: { problems: { row: number; problem: string }[] }) {
  const { t } = useStore();
  if (!problems.length) return null;
  return (
    <details>
      <summary>
        {problems.length === 1
          ? t("1 row cannot be used", "1 Zeile kann nicht verwendet werden")
          : t(
              `${problems.length} rows cannot be used`,
              `${problems.length} Zeilen können nicht verwendet werden`,
            )}
      </summary>
      <ul>
        {problems.slice(0, 50).map((p) => (
          <li key={p.row}>
            {t("Row", "Zeile")} {p.row}: {p.problem}
          </li>
        ))}
      </ul>
    </details>
  );
}
