"use client";
import { CircleSlash } from "lucide-react";
import Link from "next/link";
import { useStore } from "@/setup/store";
import { Empty, PageHead } from "./kit";

export function NotFound() {
  const { t } = useStore();
  return (
    <div className="page">
      <PageHead icon={CircleSlash} title={t("Not found", "Nicht gefunden")} />
      <div className="page-main">
        <Empty
          icon={CircleSlash}
          title={t("This page does not exist", "Diese Seite gibt es nicht")}
        >
          <Link className="btn line" href="/">
            <span>{t("Quick check", "Schnelltest")}</span>
          </Link>
        </Empty>
      </div>
    </div>
  );
}
