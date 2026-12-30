"use client";
/** The tone check for many texts: says first what it sends, then runs in requests that can be stopped. */
import { AudioLines } from "lucide-react";
import { useRef, useState } from "react";
import { useLive } from "@/lib/live/use-live";
import type { ToneAnswer } from "@/server/tone";
import { change } from "@/setup/store";
import { plural } from "@/setup/words";
import type { ToneFinding } from "@/setup/work";
import { Button } from "./kit";
import { failure, PrivacyLink, Progress, Runs } from "./parts";
import type { OverviewData } from "./useOverview";

export function ToneRun({ data }: { data: OverviewData }) {
  const { t, plan, today } = data;
  const live = useLive<ToneAnswer>("/api/tone");
  const [run, setRun] = useState<{ at: number; of: number } | null>(null);
  const [note, setNote] = useState("");
  const stopped = useRef(false);
  const total = plan.read + plan.waiting + plan.tooLong;
  if (!total) return null;

  async function start() {
    stopped.current = false;
    setNote("");
    // Which texts are waiting changes with every answer, so the plan of now is kept.
    const { batches } = plan;
    let dropped = 0;
    for (const [i, b] of batches.entries()) {
      if (stopped.current) break;
      setRun({ at: i + 1, of: batches.length });
      const ids = new Map(b.texts.map((x, k) => [`t${k + 1}`, x.id]));
      const answer = await live.run({
        lang: b.lang,
        rules: b.rules.map(({ id, severity, rule, breaks, fine }) => ({
          id,
          severity,
          rule,
          breaks,
          fine,
        })),
        texts: b.texts.map((x, k) => ({ id: `t${k + 1}`, text: x.text })),
      });
      if (!answer) break;
      dropped += answer.dropped;
      change((w) => {
        const tone = { ...w.tone };
        for (const [short, id] of ids) {
          if (!w.texts.some((x) => x.id === id)) continue; // removed in the meantime
          const findings = answer.findings
            .filter((f) => f.text === short)
            .map((f): ToneFinding => ({ ...f, rule_type: "judgement", fix: null }));
          tone[id] = { on: today, rules: b.key, findings };
        }
        return { ...w, tone };
      });
    }
    setRun(null);
    if (dropped) {
      setNote(
        t(
          `${plural(dropped, "remark was", "remarks were")} left out, because the quoted words are not in the text.`,
          `${plural(dropped, "Hinweis fehlt", "Hinweise fehlen")}, weil die zitierten Wörter nicht im Text stehen.`,
        ),
      );
    }
  }
  const off = live.live && !live.live.ready;
  const n = plan.batches.length;
  const left = live.quota?.remaining;
  const quiet = !run && !plan.waiting && !live.error && !note;
  return (
    <section className={quiet ? "tone-run quiet" : "tone-run"} aria-label={t("Tone", "Ton")}>
      <AudioLines aria-hidden="true" />
      <div>
        <p>
          <b>{t("Tone:", "Ton:")}</b>{" "}
          {t(
            `${plan.read} of ${plural(total, "text", "texts")} read.`,
            `${plan.read} von ${plural(total, "Text", "Texten")} gelesen.`,
          )}{" "}
          {plan.tooLong > 0 &&
            t(
              `${plan.tooLong} too long to be read here.`,
              `${plan.tooLong} zu lang, um hier gelesen zu werden.`,
            )}{" "}
          {data.isExample &&
            plan.read > 0 &&
            t("These are saved answers.", "Das sind gespeicherte Antworten.")}{" "}
          {plan.read > 0 &&
            !run &&
            t(
              "A finding about tone counts only after you confirm it.",
              "Ein Befund zum Ton zählt erst, wenn Sie ihn bestätigen.",
            )}
        </p>
        {!run && plan.waiting > 0 && (
          <p>
            {off ? (
              failure({ code: "not_configured", message: "" }, t)
            ) : (
              <>
                {t(
                  `This sends ${plural(plan.waiting, "text", "texts")} and your tone rules to an AI service, in ${plural(n, "request", "requests")}. No names of locations are added, and we store nothing. Do not send personal or confidential data.`,
                  `Das schickt ${plural(plan.waiting, "Text", "Texte")} und Ihre Tonregeln an einen KI-Dienst, in ${plural(n, "Anfrage", "Anfragen")}. Standortnamen kommen nicht dazu, und wir speichern nichts. Schicken Sie keine persönlichen oder vertraulichen Daten.`,
                )}{" "}
                <Runs quota={live.quota} />{" "}
                {left !== undefined &&
                  left > 0 &&
                  left < n &&
                  t(`So ${left} of ${n} can run today.`, `Heute gehen also ${left} von ${n}.`)}{" "}
                <PrivacyLink />
              </>
            )}
          </p>
        )}
        {live.error && !run && (
          <p role="alert" className="error">
            {live.error.code === "cancelled"
              ? t(
                  "Stopped. What was read so far is kept.",
                  "Gestoppt. Was bis dahin gelesen wurde, bleibt.",
                )
              : failure(live.error, t)}
          </p>
        )}
        {note && <p role="status">{note}</p>}
        {run && (
          <Progress
            steps={live.steps}
            prefix={t(`Request ${run.at} of ${run.of}`, `Anfrage ${run.at} von ${run.of}`)}
            onStop={() => {
              stopped.current = true;
              live.stop();
            }}
          />
        )}
      </div>
      {!run && plan.waiting > 0 && !off && (
        <Button onClick={() => void start()}>
          {t(
            `Check the tone of ${plural(plan.waiting, "text", "texts")}`,
            `Ton von ${plural(plan.waiting, "Text", "Texten")} prüfen`,
          )}
        </Button>
      )}
    </section>
  );
}
