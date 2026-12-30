"use client";
/** Small pieces that several pages use. */
import { Check, Copy as CopyIcon, LoaderCircle, Square, X } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { Quota } from "@/lib/live/quota";
import type { Failure, StepView } from "@/lib/live/use-live";
import { useT } from "@/setup/store";
import { plural, type T } from "@/setup/words";
import { Button } from "./kit";

type Aria = { id: string; "aria-describedby"?: string; "aria-invalid"?: true };

/** A label, an optional hint, one control and its error, tied together for screen readers. */
export function Field({
  label,
  hint,
  error,
  className = "",
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  className?: string;
  children: (aria: Aria) => ReactNode;
}) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      {hint && (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {children({
        id,
        ...(described && { "aria-describedby": described }),
        ...(error && { "aria-invalid": true }),
      })}
      {error && (
        <p className="error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function Copy({
  text,
  label,
  look,
}: {
  text: string | (() => string);
  label: string;
  look?: "plain" | "line" | "primary";
}) {
  const { t } = useT();
  const [state, setState] = useState<"" | "done" | "failed">("");
  useEffect(() => {
    if (!state) return;
    const timer = setTimeout(() => setState(""), 3_000);
    return () => clearTimeout(timer);
  }, [state]);
  return (
    <Button
      look={look}
      icon={state === "done" ? Check : CopyIcon}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(typeof text === "string" ? text : text());
          setState("done");
        } catch {
          setState("failed");
        }
      }}
    >
      <span aria-live="polite">
        {state === "done"
          ? t("Copied", "Kopiert")
          : state === "failed"
            ? t("Copying was blocked", "Kopieren wurde blockiert")
            : label}
      </span>
    </Button>
  );
}

/** Says what happened, and goes away by itself. */
export function Toast({
  children,
  action,
  onClose,
}: {
  children: ReactNode;
  action?: [string, () => void];
  onClose: () => void;
}) {
  const { t } = useT();
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const timer = setTimeout(() => close.current(), 10_000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="toast" role="status">
      <span>{children}</span>
      {action && (
        <Button look="plain" onClick={action[1]}>
          {action[0]}
        </Button>
      )}
      <button
        type="button"
        className="icon-btn plain"
        aria-label={t("Close", "Schließen")}
        onClick={onClose}
      >
        <X aria-hidden="true" />
      </button>
    </div>
  );
}

export function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

const GERMAN: Record<string, string> = {
  not_configured: "Tonprüfungen sind gerade abgeschaltet. Alles andere funktioniert weiter.",
  limit_visitor:
    "Sie haben die freien Anfragen für heute verbraucht. Alles andere funktioniert weiter.",
  limit_global:
    "Die freien Anfragen dieser Seite sind für heute verbraucht. Alles andere funktioniert weiter.",
  limit_unavailable:
    "Tonprüfungen pausieren, weil das Tageslimit nicht geprüft werden kann. Versuchen Sie es in ein paar Minuten noch einmal.",
  too_large: "Das ist zu viel Text auf einmal. Kürzen Sie ihn und versuchen Sie es noch einmal.",
  bad_input: "Diese Eingabe geht so nicht. Prüfen Sie Länge und Inhalt.",
  forbidden: "Die Anfrage kam nicht von dieser Seite. Laden Sie die Seite neu.",
  model_busy:
    "Der KI-Dienst ist ausgelastet. Ihr Text ist noch da. Versuchen Sie es in einer Minute noch einmal.",
  model_failed:
    "Der KI-Dienst hat nicht geantwortet. Ihr Text ist noch da. Versuchen Sie es noch einmal.",
  bad_answer: "Die Antwort war nicht lesbar und wurde nicht gezählt. Versuchen Sie es noch einmal.",
  timeout: "Das hat zu lange gedauert und wurde beendet. Versuchen Sie es mit weniger Text.",
  internal: "Bei uns ist etwas schiefgegangen. Ihr Text ist noch da. Versuchen Sie es noch einmal.",
};
const ENGLISH: Record<string, string> = {
  not_configured: "Tone checks are switched off right now. Everything else keeps working.",
  limit_visitor: "You have used today’s free requests. Everything else keeps working.",
  limit_global:
    "This site has used all its free requests for today. Everything else keeps working.",
};
/** The kit speaks of saved answers. Here, everything except tone goes on without the service. */
export const failure = (e: Failure, t: T) =>
  t(ENGLISH[e.code] ?? e.message, GERMAN[e.code] ?? GERMAN.internal!);

const STEPS: Record<string, [string, string]> = {
  "Reading the texts": ["Reading for tone", "Der Ton wird gelesen"],
  "Reading your guide": ["Reading your guide", "Ihr Leitfaden wird gelesen"],
  "Looking for each quote in the text": [
    "Looking for each quote in the text",
    "Jedes Zitat wird im Text gesucht",
  ],
  "Looking for each sentence in your guide": [
    "Looking for each source sentence in your guide",
    "Jeder Quellsatz wird im Leitfaden gesucht",
  ],
};

export function Progress({
  steps,
  prefix,
  onStop,
}: {
  steps: StepView[];
  prefix?: string;
  onStop: () => void;
}) {
  const { t } = useT();
  const now = steps.findLast((s) => s.state === "active");
  const name = now
    ? t(...(STEPS[now.label] ?? [now.label, now.label]))
    : t("Sending", "Wird gesendet");
  return (
    <div className="progress">
      <p role="status">
        <LoaderCircle className="spin" aria-hidden="true" />
        {prefix && `${prefix}: `}
        {name}
      </p>
      <Button icon={Square} onClick={onStop}>
        {t("Stop", "Stopp")}
      </Button>
    </div>
  );
}

export function Runs({ quota }: { quota?: Quota }) {
  const { t } = useT();
  if (!quota) return null;
  const n = quota.remaining;
  return (
    <span>
      {t(
        `${plural(n, "request", "requests")} left today.`,
        `Heute noch ${plural(n, "Anfrage", "Anfragen")} frei.`,
      )}
    </span>
  );
}

export function PrivacyLink() {
  const { t } = useT();
  return <Link href="/privacy">{t("Privacy", "Datenschutz")}</Link>;
}

const FORMAT = {
  en: new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }),
  de: new Intl.DateTimeFormat("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }),
};
const MONTH = {
  en: new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }),
  de: new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric", timeZone: "UTC" }),
};
export const day = (iso: string, lang: "de" | "en") =>
  iso ? FORMAT[lang].format(new Date(`${iso}T00:00:00Z`)) : "";
export const month = (ym: string, lang: "de" | "en") =>
  MONTH[lang].format(new Date(`${ym}-01T00:00:00Z`));
