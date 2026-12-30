"use client";
/** One text by hand, or many from a file. Both open from every page. */
import { type FormEvent, useRef, useState } from "react";
import type { Lang } from "@/engine/types";
import { change, useStore } from "@/setup/store";
import { readTexts, TEXT_FIELDS } from "@/setup/table";
import { channelName, plural } from "@/setup/words";
import { addLocations, addTexts, CHANNELS, MAX_TEXT, MAX_TEXTS, sameName } from "@/setup/work";
import { Button, Modal } from "./kit";
import { Field } from "./parts";
import { Skipped, TableInput } from "./TableInput";

type Props = { open: boolean; onClose: () => void };

export function AddText({ open, onClose }: Props) {
  const { t } = useStore();
  return (
    <Modal open={open} onClose={onClose} title={t("Add a text", "Text hinzufügen")}>
      <One onClose={onClose} />
    </Modal>
  );
}
export function ImportTexts({ open, onClose }: Props) {
  const { t } = useStore();
  return (
    <Modal open={open} onClose={onClose} title={t("Import texts", "Texte importieren")}>
      <Many onClose={onClose} />
    </Modal>
  );
}

function One({ onClose }: { onClose: () => void }) {
  const { t, lang, work, today } = useStore();
  const places = work.network.locations;
  const blank = {
    place: places[0]?.id ?? "",
    name: "",
    channel: "social",
    date: today,
    url: "",
    text: "",
  };
  const [v, setV] = useState(blank);
  const [more, setMore] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof typeof v, string>>>({});
  const area = useRef<HTMLTextAreaElement>(null);
  const place = places.some((p) => p.id === v.place) ? v.place : (places[0]?.id ?? "");
  function submit(e: FormEvent) {
    e.preventDefault();
    const wrong: typeof errors = {};
    if (!v.text.trim()) wrong.text = t("Paste the text.", "Fügen Sie den Text ein.");
    if (v.text.length > MAX_TEXT)
      wrong.text = t(
        `At most ${MAX_TEXT} characters. This one has ${v.text.length}.`,
        `Höchstens ${MAX_TEXT} Zeichen. Dieser hat ${v.text.length}.`,
      );
    if (work.texts.length >= MAX_TEXTS)
      wrong.text = t(
        `This page keeps up to ${MAX_TEXTS} texts. Remove some first.`,
        `Diese Seite behält bis zu ${MAX_TEXTS} Texte. Entfernen Sie zuerst einige.`,
      );
    if (!v.date) wrong.date = t("Enter a day.", "Geben Sie einen Tag ein.");
    if (!places.length && !/[\p{L}\p{N}]/u.test(v.name))
      wrong.name = t("Which location is it from?", "Von welchem Standort ist er?");
    setErrors(wrong);
    if (Object.keys(wrong).length) return;
    const all = places.length ? work : addLocations(work, [{ name: v.name.trim() }], lang);
    const location = places.length ? place : all.network.locations.at(-1)!.id;
    const { channel, date } = v;
    const row = { location, channel, date, url: v.url.trim(), text: v.text.trim() };
    const added = addTexts(all, [row], today);
    if (added.same) {
      return setErrors({
        text: t("This text is in the list already.", "Dieser Text steht schon in der Liste."),
      });
    }
    change(() => added.work, t("The text was added.", "Der Text wurde hinzugefügt."));
    if (!more) return onClose();
    setV({ ...v, text: "", url: "", place });
    area.current?.focus();
  }
  return (
    <form noValidate onSubmit={submit} className="one-text">
      <Field label={t("Text", "Text")} error={errors.text}>
        {(aria) => (
          <textarea
            {...aria}
            ref={area}
            rows={6}
            value={v.text}
            onChange={(e) => setV({ ...v, text: e.target.value })}
          />
        )}
      </Field>
      {places.length ? (
        <Field label={t("Location", "Standort")}>
          {(aria) => (
            <select {...aria} value={place} onChange={(e) => setV({ ...v, place: e.target.value })}>
              {places.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      ) : (
        <Field
          label={t("Location", "Standort")}
          hint={t("It is added to your list.", "Er kommt in Ihre Liste.")}
          error={errors.name}
        >
          {(aria) => (
            <input
              {...aria}
              value={v.name}
              onChange={(e) => setV({ ...v, name: e.target.value })}
            />
          )}
        </Field>
      )}
      <div className="pair">
        <Field label={t("Where it appeared", "Wo er erschien")}>
          {(aria) => (
            <select
              {...aria}
              value={v.channel}
              onChange={(e) => setV({ ...v, channel: e.target.value })}
            >
              {[...new Set([...work.network.channels, ...CHANNELS])].map((c) => (
                <option key={c} value={c}>
                  {channelName(c, t)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t("Day", "Tag")} error={errors.date}>
          {(aria) => (
            <input
              {...aria}
              type="date"
              value={v.date}
              onChange={(e) => setV({ ...v, date: e.target.value })}
            />
          )}
        </Field>
      </div>
      <Field label={t("Link (optional)", "Link (optional)")}>
        {(aria) => (
          <input
            {...aria}
            type="url"
            value={v.url}
            onChange={(e) => setV({ ...v, url: e.target.value })}
          />
        )}
      </Field>
      <p className="quiet">
        {t(
          "Texts stay in your browser. Only a tone check, which you start yourself, sends them to an AI service.",
          "Texte bleiben in Ihrem Browser. Nur eine Tonprüfung, die Sie selbst starten, schickt sie an einen KI-Dienst.",
        )}
      </p>
      <div className="actions end">
        <label className="tick">
          <input type="checkbox" checked={more} onChange={(e) => setMore(e.target.checked)} />
          {t("Add another one after it", "Danach noch einen hinzufügen")}
        </label>
        <Button type="submit" look="primary">
          {t("Add text", "Text hinzufügen")}
        </Button>
      </div>
    </form>
  );
}

function Many({ onClose }: { onClose: () => void }) {
  const { t, lang, work, today } = useStore();
  const places = work.network.locations;
  const [where, setWhere] = useState("");
  const [channel, setChannel] = useState("social");
  const names = {
    text: t("Text", "Text"),
    location: t("Location", "Standort"),
    date: t("Day", "Tag"),
    channel: t("Where it appeared", "Wo er erschien"),
    url: t("Link", "Link"),
  };
  return (
    <TableInput
      fields={TEXT_FIELDS}
      names={names}
      required="text"
      hint={t(
        "One text per row, with headings if you have them.",
        "Ein Text pro Zeile, mit Überschriften, wenn es welche gibt.",
      )}
    >
      {({ rows, match, first }) => {
        const location = places.find((p) => p.id === where)?.name ?? places[0]?.name ?? "";
        const read = readTexts(rows, match, first, places, { location, date: today, channel }, t);
        const n = read.texts.length;
        const room = MAX_TEXTS - work.texts.length;
        return (
          <>
            {match.location < 0 && places.length > 0 && (
              <Field label={t("All of them are from", "Alle sind von")}>
                {(aria) => (
                  <select
                    {...aria}
                    value={where || places[0]!.id}
                    onChange={(e) => setWhere(e.target.value)}
                  >
                    {places.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            {match.location < 0 && !places.length && (
              <p className="error">
                {t(
                  "Choose the column with the location, or add a location first.",
                  "Wählen Sie die Spalte mit dem Standort, oder legen Sie zuerst einen Standort an.",
                )}
              </p>
            )}
            {match.channel < 0 && (
              <Field label={t("All of them appeared in", "Alle erschienen in")}>
                {(aria) => (
                  <select {...aria} value={channel} onChange={(e) => setChannel(e.target.value)}>
                    {CHANNELS.map((c) => (
                      <option key={c} value={c}>
                        {channelName(c, t)}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            {match.date < 0 && (
              <p>
                {t(
                  "Without a column for the day, today is used.",
                  "Ohne Spalte für den Tag gilt heute.",
                )}
              </p>
            )}
            {read.unknown.length > 0 && (
              <p>
                {t(
                  `Not in your list yet, and added with it: ${read.unknown.slice(0, 8).join(", ")}${read.unknown.length > 8 ? ` and ${read.unknown.length - 8} more` : ""}.`,
                  `Noch nicht in Ihrer Liste und dann mit angelegt: ${read.unknown.slice(0, 8).join(", ")}${read.unknown.length > 8 ? ` und ${read.unknown.length - 8} weitere` : ""}.`,
                )}
              </p>
            )}
            {n > room && (
              <p className="error" role="alert">
                {t(
                  `This page keeps up to ${MAX_TEXTS} texts. There is room for ${room}.`,
                  `Diese Seite behält bis zu ${MAX_TEXTS} Texte. Es ist noch Platz für ${room}.`,
                )}
              </p>
            )}
            <Skipped problems={read.problems} />
            <Button
              look="primary"
              disabled={!n || n > room}
              onClick={() => {
                const all = addLocations(
                  work,
                  read.unknown.map((name) => ({ name })),
                  lang as Lang,
                );
                const id = (name: string) =>
                  all.network.locations.find((p) => p.id === name || sameName(p, name))!.id;
                const added = addTexts(
                  all,
                  read.texts.map((x) => ({ ...x, location: id(x.location) })),
                  today,
                );
                const fresh = n - added.same;
                change(
                  () => added.work,
                  t(
                    `${plural(fresh, "text", "texts")} added.`,
                    `${plural(fresh, "Text", "Texte")} hinzugefügt.`,
                  ) +
                    (added.same
                      ? t(` ${added.same} were there already.`, ` ${added.same} waren schon da.`)
                      : ""),
                );
                onClose();
              }}
            >
              {t(`Add ${plural(n, "text", "texts")}`, `${plural(n, "Text", "Texte")} hinzufügen`)}
            </Button>
          </>
        );
      }}
    </TableInput>
  );
}
