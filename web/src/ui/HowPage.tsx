"use client";
import { BookOpen } from "lucide-react";
import network from "@/data/network_results.json";
import results from "@/data/results.json";
import { useStore } from "@/setup/store";
import { PageHead } from "./kit";
import { KINDS } from "@/setup/words";

interface Score {
  expected: number;
  found: number;
  false_alarms: number;
}

const SOURCE = "https://github.com/jayAInth/brandcheck";

/** The notes of the test set are in English. These are the same sentences in German. */
const NOTES: Record<string, string> = {
  "altona-10-02": "Falle: Der Text erklärt den früheren Namen.",
  "kiel-11-04": "Falle: Das alte Angebot wird erwähnt, um zu sagen, dass es vorbei ist.",
  "oldenburg-11-01": "Falle: Die Nummer gehört einem Partner.",
  "altona-11-01": "Ein Rabatt in Worten. Für Code schwer.",
};

export function HowPage() {
  const { t, lang } = useStore();
  const { all, heldout } = results.check;
  const byType = all.by_type as Record<string, Score>;
  const half = heldout.by_type as Record<string, Score>;
  const of = (s: Score) => t(`${s.found} of ${s.expected}`, `${s.found} von ${s.expected}`);
  const row = (name: string, a: Score, b: Score, sum = false) => (
    <tr key={name} className={sum ? "sum" : ""}>
      <th scope="row">{name}</th>
      <td data-label={t("Found, held out", "Gefunden, zurückgehalten")}>{of(b)}</td>
      <td data-label={t("False alarms, held out", "Fehlalarme, zurückgehalten")}>
        {b.false_alarms}
      </td>
      <td data-label={t("Found, all", "Gefunden, alle")}>{of(a)}</td>
      <td data-label={t("False alarms, all", "Fehlalarme, alle")}>{a.false_alarms}</td>
    </tr>
  );
  return (
    <div className="page">
      <PageHead icon={BookOpen} title={t("How it works", "So funktioniert es")} />
      <div className="page-main" tabIndex={0}>
        <article className="read">
          <h2>{t("Exact rules run in your browser", "Exakte Regeln laufen in Ihrem Browser")}</h2>
          <p>
            {t(
              "A banned word, an expired offer or a wrong phone number needs no judgement. Code finds them, always at the same place, for free, and without sending your text anywhere. It is literal: “our autumn offer is over” is reported as an old offer too.",
              "Ein verbotenes Wort, ein abgelaufenes Angebot oder eine falsche Nummer braucht kein Urteil. Code findet sie, immer an derselben Stelle, kostenlos und ohne Ihren Text zu verschicken. Er nimmt alles wörtlich: Auch „unser Herbstangebot ist vorbei“ wird als altes Angebot gemeldet.",
            )}
          </p>
          <h2>{t("Tone is read by a language model", "Den Ton liest ein Sprachmodell")}</h2>
          <p>
            {t(
              "Mockery, pressure or a promise nobody can keep cannot be matched word by word. If you start a tone check, the server sends up to eight short texts with your tone rules to a language model. The model has to copy the words it means. Code then looks for them in your text. If they are not there, the remark is dropped and counted. A suggested wording is shown only if its numbers and links are unchanged and it breaks no exact rule.",
              "Spott, Druck oder ein Versprechen, das niemand halten kann, lassen sich nicht Wort für Wort suchen. Wenn Sie eine Tonprüfung starten, schickt der Server bis zu acht kurze Texte mit Ihren Tonregeln an ein Sprachmodell. Das Modell muss die gemeinten Wörter abschreiben. Code sucht sie dann in Ihrem Text. Stehen sie nicht dort, fällt der Hinweis weg und wird gezählt. Eine vorgeschlagene Formulierung erscheint nur, wenn Zahlen und Links gleich bleiben und sie gegen keine exakte Regel verstößt.",
            )}
          </p>
          <p>
            {t(
              "This proves that the quoted words exist, not that the remark is right. So each one is a question to a person, and counts only after somebody confirmed it.",
              "Das beweist, dass es die zitierten Wörter gibt, nicht, dass der Hinweis stimmt. Deshalb ist jeder eine Frage an einen Menschen und zählt erst, wenn ihn jemand bestätigt hat.",
            )}
          </p>
          <h2>{t("No score, no ranking", "Keine Note, keine Rangliste")}</h2>
          <p>
            {t(
              "A location that publishes a lot collects more findings than a silent one. So the overview says what is open and how much was checked. “Nothing checked” and “too little to judge” never appear as “no problems found”.",
              "Ein Standort, der viel veröffentlicht, sammelt mehr Befunde als ein stiller. Deshalb zeigt die Übersicht, was offen ist und wie viel geprüft wurde. „Nichts geprüft“ und „zu wenig für ein Urteil“ erscheinen nie als „nichts gefunden“.",
            )}
          </p>
          <h2>
            {t("Take your set-up to the command line", "Ihre Einrichtung auf der Kommandozeile")}
          </h2>
          <p>
            {t(
              "“Save set-up as a file” writes one JSON file with rules, locations, offers and texts. The open-source program reads the same file, so you can check on your own computers, with your own model, every month:",
              "„Einrichtung als Datei sichern“ schreibt eine JSON-Datei mit Regeln, Standorten, Angeboten und Texten. Das quelloffene Programm liest dieselbe Datei. So prüfen Sie jeden Monat auf eigenen Rechnern und mit eigenem Modell:",
            )}
          </p>
          <pre tabIndex={0}>
            <code>{`git clone ${SOURCE}.git && cd brandcheck && uv sync
uv run brandcheck network check brandcheck-my-company.json`}</code>
          </pre>

          <h2>{t("What the tests showed", "Was die Tests gezeigt haben")}</h2>
          <p>
            {t(
              `Both test sets are synthetic. The author of the rules also wrote the texts and marked the mistakes in them, so expect less on real texts. The model was ${network.models.join(", ")} on ${network.recorded_on.join(", ")}, called by the command line. The tone check on this website asks for a bit more, a suggested wording, and may use another model. Its accuracy was not measured.`,
              `Beide Testsätze sind künstlich. Wer die Regeln schrieb, schrieb auch die Texte und markierte die Fehler darin. Bei echten Texten ist also weniger zu erwarten. Das Modell war ${network.models.join(", ")} am ${network.recorded_on.join(", ")}, aufgerufen von der Kommandozeile. Die Tonprüfung dieser Website fragt etwas mehr ab, nämlich eine Formulierung, und nutzt vielleicht ein anderes Modell. Ihre Genauigkeit wurde nicht gemessen.`,
            )}
          </p>
          <h3>{t("The example franchise", "Das Beispiel-Franchise")}</h3>
          <p>
            {t(
              `${network.texts} texts, ${network.different_texts} of them different, from 12 locations. Code found ${network.code.found} of ${network.code.expected} planted mistakes with ${network.code.false_alarms} false alarms. The model found ${network.model.found} of ${network.model.expected} with ${network.model.false_alarms} false alarms. Five is a very small number.`,
              `${network.texts} Texte, davon ${network.different_texts} verschiedene, von 12 Standorten. Code fand ${network.code.found} von ${network.code.expected} eingebauten Fehlern, bei ${network.code.false_alarms} Fehlalarmen. Das Modell fand ${network.model.found} von ${network.model.expected}, bei ${network.model.false_alarms} Fehlalarmen. Fünf ist eine sehr kleine Zahl.`,
            )}
          </p>
          <p>{t("Every mistake it made:", "Alle Fehler dabei:")}</p>
          <ul>
            {[...network.code.mistakes, ...network.model.mistakes].map((m) => (
              <li key={m.item}>
                {m.missed.length
                  ? t("Missed. ", "Übersehen. ")
                  : t("False alarm for ", "Fehlalarm bei ") +
                    m.false_alarms.map((f) => t(`“${f.quote}”`, `„${f.quote}“`)).join(", ") +
                    ". "}
                {lang === "de" ? NOTES[m.item] : m.note}
              </li>
            ))}
          </ul>
          <h3>{t("Single texts, two made-up brands", "Einzelne Texte, zwei erfundene Marken")}</h3>
          <p>
            {t(
              `${all.texts} texts, ${all.clean.texts} of them without a mistake. Half were held out while the instructions for the model were adjusted. ${all.clean.with_false_alarm} of the ${all.clean.texts} clean texts got a false alarm.`,
              `${all.texts} Texte, davon ${all.clean.texts} ohne Fehler. Die Hälfte wurde zurückgehalten, während die Anweisungen für das Modell angepasst wurden. ${all.clean.with_false_alarm} der ${all.clean.texts} fehlerfreien Texte bekamen einen Fehlalarm.`,
            )}
          </p>
          <table className="ledger numbers">
            <thead>
              <tr>
                <td />
                <th scope="col">{t("Found, held out", "Gefunden, zurückgehalten")}</th>
                <th scope="col">{t("False alarms", "Fehlalarme")}</th>
                <th scope="col">{t("Found, all", "Gefunden, alle")}</th>
                <th scope="col">{t("False alarms", "Fehlalarme")}</th>
              </tr>
            </thead>
            <tbody>
              {(Object.keys(KINDS) as (keyof typeof KINDS)[])
                .filter((k) => byType[k] && k !== "judgement")
                .map((k) => row(t(...KINDS[k].name), byType[k]!, half[k]!))}
              {row(
                t("All exact rules", "Alle exakten Regeln"),
                all.deterministic,
                heldout.deterministic,
                true,
              )}
              {row(
                t("Tone, by the model", "Ton, vom Modell"),
                all.judgement,
                heldout.judgement,
                true,
              )}
            </tbody>
          </table>
          <p className="quiet">
            {t("Every text and every result is in the ", "Alle Texte und Ergebnisse stehen im ")}
            <a href={`${SOURCE}/tree/main/evals`}>{t("source code", "Quellcode")}</a>.
          </p>
          <h2>{t("What it cannot do", "Was es nicht kann")}</h2>
          <ul>
            <li>
              {t(
                "Pictures, logos and colours. Only text is checked.",
                "Bilder, Logos und Farben. Geprüft wird nur Text.",
              )}
            </li>
            <li>
              {t(
                "Other languages than German and English.",
                "Andere Sprachen als Deutsch und Englisch.",
              )}
            </li>
            <li>
              {t("Prices in other currencies than euros.", "Preise in anderen Währungen als Euro.")}
            </li>
            <li>
              {t(
                "Work together: your set-up is in one browser. Pass it on as a file.",
                "Zusammenarbeit: Ihre Einrichtung liegt in einem Browser. Geben Sie sie als Datei weiter.",
              )}
            </li>
            <li>{t("Legal advice.", "Rechtsberatung.")}</li>
          </ul>
        </article>
      </div>
    </div>
  );
}
