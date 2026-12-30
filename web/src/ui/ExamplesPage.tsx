"use client";
import { MessageSquareText, Store } from "lucide-react";
import Link from "next/link";
import { brandOf, example } from "@/data";
import { useStore } from "@/setup/store";
import { exampleTitle } from "./examples";
import { Chip, PageHead } from "./kit";
import { ExampleButton } from "./Shell";

const SINGLE = ["w05", "w26", "w08", "w12", "p24", "p10"];

export function ExamplesPage() {
  const { t } = useStore();
  return (
    <div className="page">
      <PageHead icon={Store} title={t("Examples", "Beispiele")} />
      <div className="page-main" tabIndex={-1}>
        <section className="group">
          <h2 className="group-head">{t("All locations", "Alle Standorte")}</h2>
          <div className="row tall">
            <Store aria-hidden="true" />
            <p>
              <b>{t("A franchise with 12 locations", "Ein Franchise mit 12 Standorten")}</b>
              <small>
                {t(
                  "Wendelrad rents out cargo bikes. Two months of posts, pages and offers are loaded, with rules, a price list and one local exception. Your own set-up stays as it is.",
                  "Wendelrad vermietet Lastenräder. Geladen werden Beiträge, Seiten und Angebote aus zwei Monaten, dazu Regeln, eine Preisliste und eine Ausnahme vor Ort. Ihre eigene Einrichtung bleibt, wie sie ist.",
                )}
              </small>
            </p>
            <ExampleButton look="primary" />
          </div>
        </section>
        <section className="group">
          <h2 className="group-head">
            {t("Single texts", "Einzelne Texte")} <span>{SINGLE.length}</span>
          </h2>
          <ul>
            {SINGLE.map((id) => example(id)!).map((e) => (
              <li key={e.id}>
                <Link className="row" href={`/?example=${e.id}`}>
                  <MessageSquareText aria-hidden="true" />
                  <span className="row-name">{exampleTitle(e, t)}</span>
                  <span className="row-says" lang={e.lang}>
                    {e.text}
                  </span>
                  <Chip>{brandOf(e).name}</Chip>
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <p className="group-note">
          {t(
            "Everything here is made up: companies, locations, texts and prices. Remarks about tone come from saved answers, so the examples open without a request.",
            "Hier ist alles erfunden: Firmen, Standorte, Texte und Preise. Hinweise zum Ton stammen aus gespeicherten Antworten, also öffnen die Beispiele ohne Anfrage.",
          )}
        </p>
      </div>
    </div>
  );
}
