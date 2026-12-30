"use client";
import { Download, Printer } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { toCsv } from "@/engine/csv";
import { inGerman } from "@/engine/message";
import type { Case } from "@/engine/network";
import { groupOf, ruleCount } from "@/setup/results";
import { channelName, describe, SEVERITY } from "@/setup/words";
import { ruleById } from "./findings";
import { Button, Empty, PageHead, Skeleton, StatusIcon } from "./kit";
import { stateName } from "./LocationDetail";
import { day, download } from "./parts";
import { checkedAmount, periodName, useOverview, verdict } from "./useOverview";

export function ReportPage() {
  const data = useOverview();
  const { t, lang, work, overview, ready, today, setMonth } = data;
  const n = work.network;
  useEffect(() => setMonth(window.location.hash.slice(1)), [setMonth]);
  const title = t("Report", "Bericht");
  if (!ready) return <Skeleton icon={Printer} title={title} />;
  if (!work.texts.length || !ruleCount(n)) {
    return (
      <div className="page">
        <PageHead icon={Printer} title={title} />
        <div className="page-main">
          <Empty
            icon={Printer}
            title={t("There is nothing to report yet", "Es gibt noch nichts zu berichten")}
          >
            <Link className="btn line" href="/overview">
              <span>{t("See what is missing", "Ansehen, was fehlt")}</span>
            </Link>
          </Empty>
        </div>
      </div>
    );
  }
  const items = new Map(work.texts.map((i) => [i.id, i]));
  const says = (c: Case) => (lang === "de" ? inGerman(c.message) : c.message);
  const views = [...overview.views].sort((a, b) => a.place.name.localeCompare(b.place.name, lang));

  function csv() {
    const head = [
      t("Location", "Standort"),
      t("Result", "Ergebnis"),
      t("Day", "Tag"),
      t("Where", "Wo"),
      t("Words", "Stelle"),
      t("What is wrong", "Was nicht stimmt"),
      t("Rule", "Regel"),
      t("How serious", "Wichtigkeit"),
      t("State", "Stand"),
      t("Correction", "Korrektur"),
      t("Link", "Link"),
      t("Text", "Text"),
    ];
    const rows = views.flatMap((v) =>
      v.cases.length
        ? v.cases.map((c) => {
            const i = items.get(c.item)!;
            const rule = ruleById(c.rule_id, n, v.place);
            return [
              v.place.name,
              verdict(v, t),
              i.date,
              channelName(i.channel, t),
              c.quote,
              says(c),
              rule ? describe(rule, n, t) : c.rule_id,
              t(...SEVERITY[c.severity]),
              stateName(c, t),
              c.fix?.replacement.replace(/^[.\s]+/, "") ?? "",
              i.url,
              i.text,
            ];
          })
        : [[v.place.name, verdict(v, t), ...Array<string>(10).fill("")]],
    );
    download(
      `brandcheck-${n.id}-${today}.csv`,
      toCsv([head, ...rows], lang === "de" ? ";" : ","),
      "text/csv;charset=utf-8",
    );
  }
  const { plan } = data;
  const tone = plan.read + plan.waiting + plan.tooLong;
  return (
    <div className="page">
      <PageHead icon={Printer} title={title}>
        <Button icon={Download} onClick={csv}>
          {t("Download as CSV", "Als CSV herunterladen")}
        </Button>
        <Button look="primary" icon={Printer} onClick={() => window.print()}>
          {t("Print or save as PDF", "Drucken oder als PDF sichern")}
        </Button>
      </PageHead>
      <div className="page-main" tabIndex={0}>
        <article className="report">
          <h2 className="report-title">
            {n.name}, {periodName(data)}
          </h2>
          {data.isExample && (
            <p>
              <b>
                {t(
                  "Example. Company, locations and texts are made up.",
                  "Beispiel. Firma, Standorte und Texte sind erfunden.",
                )}
              </b>
            </p>
          )}
          <p>
            {day(overview.period.from, lang)} {t("to", "bis")} {day(overview.period.to, lang)}.{" "}
            {t("Made on", "Erstellt am")} {day(today, lang)}.{" "}
            {tone > 0
              ? t(
                  `Tone was read in ${plan.read} of ${tone} texts.`,
                  `Der Ton wurde in ${plan.read} von ${tone} Texten gelesen.`,
                )
              : t("There are no tone rules.", "Es gibt keine Tonregeln.")}{" "}
            {t(
              "The check is automatic and can be wrong. A person decides about each point.",
              "Die Prüfung ist automatisch und kann sich irren. Über jeden Punkt entscheidet ein Mensch.",
            )}
          </p>
          {views.map((v) => (
            <section key={v.place.id}>
              <h3>
                <StatusIcon group={groupOf(v)} />
                {v.place.name}
              </h3>
              <p>
                {verdict(v, t)}. {t("Checked:", "Geprüft:")} {checkedAmount(v, t)}.
              </p>
              {v.cases.length > 0 && (
                <table className="ledger">
                  <thead>
                    <tr>
                      <th scope="col">{t("Where", "Wo")}</th>
                      <th scope="col">{t("Words", "Stelle")}</th>
                      <th scope="col">{t("What is wrong", "Was nicht stimmt")}</th>
                      <th scope="col">{t("State", "Stand")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.cases.map((c) => {
                      const i = items.get(c.item)!;
                      return (
                        <tr key={c.key}>
                          <td>
                            {day(i.date, lang)}, {channelName(i.channel, t)}
                          </td>
                          <td>{c.quote.length > 120 ? `${c.quote.slice(0, 120)}…` : c.quote}</td>
                          <td>{says(c)}</td>
                          <td>{stateName(c, t)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </section>
          ))}
        </article>
      </div>
    </div>
  );
}
