"use client";
import { ShieldCheck, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteEverything, useStore } from "@/setup/store";
import { Button, Confirm, PageHead } from "./kit";

export function PrivacyPage() {
  const { t } = useStore();
  const [gone, setGone] = useState(false);
  return (
    <div className="page">
      <PageHead icon={ShieldCheck} title={t("Privacy", "Datenschutz")} />
      <div className="page-main" tabIndex={0}>
        <article className="read">
          <h2>{t("What stays in your browser", "Was in Ihrem Browser bleibt")}</h2>
          <p>
            {t(
              "Your rules, locations, texts and decisions, the text in the quick check and your choice of language and appearance are kept in the storage of this browser. The app does not send them anywhere, except for the two cases below. There are no accounts and no cookies.",
              "Ihre Regeln, Standorte, Texte und Entscheidungen, der Text im Schnelltest und die gewählte Sprache und Darstellung liegen im Speicher dieses Browsers. Die App schickt sie nirgendwohin, außer in den zwei Fällen unten. Es gibt keine Konten und keine Cookies.",
            )}
          </p>
          <h2>{t("What is sent, and when", "Was verschickt wird, und wann")}</h2>
          <ul>
            <li>
              {t(
                "A tone check sends the texts you chose and your tone rules.",
                "Eine Tonprüfung schickt die gewählten Texte und Ihre Tonregeln.",
              )}
            </li>
            <li>
              {t(
                "Drafting rules sends the guide you pasted.",
                "Das Entwerfen von Regeln schickt den eingefügten Leitfaden.",
              )}
            </li>
          </ul>
          <p>
            {t(
              "They go through the server of this app to an AI service, which processes them to create the answer: Groq (USA) or, when its free plan is full, OpenRouter (USA), which passes the text on to the company that runs the model. Names of locations are not added, but a text can contain them. The app does not store or log your texts or the answers. Do not enter personal or confidential data.",
              "Sie gehen über den Server dieser App an einen KI-Dienst, der sie verarbeitet, um die Antwort zu erstellen: Groq (USA) oder, wenn dessen Gratis-Kontingent voll ist, OpenRouter (USA), das den Text an den Betreiber des Modells weitergibt. Namen von Standorten kommen nicht dazu, können aber im Text stehen. Die App speichert und protokolliert weder Ihre Texte noch die Antworten. Geben Sie keine persönlichen oder vertraulichen Daten ein.",
            )}
          </p>
          <h2>{t("Counting requests", "Zählen der Anfragen")}</h2>
          <p>
            {t(
              "To limit free requests, the server makes a code from your IP address that changes every day, and counts with it. The address itself is not kept by the app. The counter is deleted automatically, normally within a few days after its day is over.",
              "Um freie Anfragen zu begrenzen, bildet der Server aus Ihrer IP-Adresse einen Code, der sich täglich ändert, und zählt damit. Die Adresse selbst bewahrt die App nicht auf. Der Zähler wird automatisch gelöscht, in der Regel wenige Tage nach Ende des Tages.",
            )}
          </p>
          <h2>{t("Delete what is stored here", "Löschen, was hier gespeichert ist")}</h2>
          <p>
            {t(
              "This removes your set-up, texts and decisions from this browser. It cannot be undone. Save them as a file first if you still need them.",
              "Das entfernt Einrichtung, Texte und Entscheidungen aus diesem Browser und lässt sich nicht zurücknehmen. Sichern Sie sie vorher als Datei, wenn Sie sie noch brauchen.",
            )}
          </p>
          <Confirm
            trigger={
              <Button icon={Trash2}>
                {t("Delete everything in this browser", "Alles in diesem Browser löschen")}
              </Button>
            }
            title={t("Delete everything?", "Alles löschen?")}
            text={t(
              "Rules, locations, texts and decisions in this browser are gone for good.",
              "Regeln, Standorte, Texte und Entscheidungen in diesem Browser sind dann endgültig weg.",
            )}
            action={t("Delete", "Löschen")}
            onConfirm={() => {
              deleteEverything();
              setGone(true);
            }}
          />
          <p role="status">{gone && t("Deleted.", "Gelöscht.")}</p>
          <h2>{t("Contact", "Kontakt")}</h2>
          <p>
            Jayanth Balaji Uppu, <a href="mailto:j.uppu@yahoo.com">j.uppu@yahoo.com</a>
          </p>
        </article>
      </div>
    </div>
  );
}
