"use client";
import { useRouter } from "next/navigation";
import { Tooltip } from "radix-ui";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { change, forgetUndo, openExample, openOwn, undo, useStore } from "@/setup/store";
import { exportWork, ImportProblem, importWork, MAX_FILE } from "@/setup/work";
import { AddText, ImportTexts } from "./AddTexts";
import { CommandMenu } from "./CommandMenu";
import { ImportLocations } from "./ImportLocations";
import { Button, Modal, useMedia } from "./kit";
import { download, Toast } from "./parts";
import { Sidebar } from "./Sidebar";
import { type DialogName, type Ui, UiContext } from "./ui";

export function ExampleButton({ look }: { look?: "primary" | "line" }) {
  const { t } = useStore();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      look={look}
      aria-disabled={busy}
      onClick={async () => {
        if (busy) return;
        setBusy(true);
        await openExample();
        router.push("/overview");
      }}
    >
      {busy
        ? t("Opening", "Wird geöffnet")
        : t("Open the example franchise", "Beispiel-Franchise öffnen")}
    </Button>
  );
}

function Notices() {
  const { t, isExample, unsaved } = useStore();
  const router = useRouter();
  return (
    <>
      {isExample && (
        <aside className="strip" aria-label={t("Example", "Beispiel")}>
          <p>
            <b>{t("Example.", "Beispiel.")}</b>{" "}
            {t(
              "Company, locations and texts are made up.",
              "Firma, Standorte und Texte sind erfunden.",
            )}
          </p>
          <Button
            look="plain"
            onClick={() => {
              openOwn();
              router.push("/rules");
            }}
          >
            {t("Use my own", "Eigene Daten nutzen")}
          </Button>
        </aside>
      )}
      {unsaved && (
        <p className="strip warning" role="alert">
          {t(
            "Your browser does not keep this set-up. It is lost when you close the tab. Save it as a file.",
            "Ihr Browser speichert diese Einrichtung nicht. Sie geht verloren, wenn Sie den Tab schließen. Sichern Sie sie als Datei.",
          )}
        </p>
      )}
    </>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const store = useStore();
  const { t, work } = store;
  const router = useRouter();
  const wide = useMedia("(min-width: 1024px)");
  const [folded, setFolded] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState(false);
  const [dialog, setDialog] = useState<DialogName | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch((o) => !o);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const ui = useMemo<Ui>(() => {
    const first = (f: () => void) => () => {
      setDrawer(false);
      f();
    };
    return {
      openDialog: (d) => {
        setDrawer(false);
        setDialog(d);
      },
      openSearch: first(() => setSearch(true)),
      showMenu: () => (wide ? setFolded(false) : setDrawer(true)),
      menuHidden: folded,
      saveFile: () =>
        download(`brandcheck-${work.network.id}.json`, exportWork(work), "application/json"),
      openFile: first(() => input.current?.click()),
    };
  }, [wide, folded, work]);

  async function read(file: File) {
    try {
      if (file.size > MAX_FILE) throw new ImportProblem(["The file is larger than 20 MB."]);
      const next = await importWork(await file.text());
      change(() => next, t("The set-up was replaced.", "Die Einrichtung wurde ersetzt."));
      router.push("/rules");
    } catch (e) {
      setProblems(e instanceof ImportProblem ? e.problems : ["This file cannot be read."]);
    }
  }
  const close = () => setDialog(null);
  return (
    <Tooltip.Provider delayDuration={400}>
      <UiContext value={ui}>
        <div className={folded ? "app folded" : "app"}>
          <a className="skip" href="#work">
            {t("Skip to the content", "Zum Inhalt springen")}
          </a>
          <div className="side">
            <Sidebar onFold={() => setFolded(true)} />
          </div>
          <div className="room">
            <Notices />
            <main id="work" tabIndex={-1}>
              {children}
            </main>
          </div>
          {store.undo && (
            <Toast
              key={store.undo.label}
              onClose={forgetUndo}
              action={[t("Undo", "Rückgängig"), undo]}
            >
              {store.undo.label}
            </Toast>
          )}
        </div>
        <Modal
          open={drawer && !wide}
          onClose={() => setDrawer(false)}
          title={t("Menu", "Menü")}
          kind="drawer"
          headless
        >
          {/* A link closes the drawer, a menu inside it does not. */}
          <div
            className="drawer-in"
            onClick={(e) => (e.target as Element).closest("a") && setDrawer(false)}
          >
            <Sidebar />
          </div>
        </Modal>
        <CommandMenu open={search} onClose={() => setSearch(false)} />
        <AddText open={dialog === "text"} onClose={close} />
        <ImportTexts open={dialog === "texts"} onClose={close} />
        <ImportLocations open={dialog === "locations"} onClose={close} />
        <Modal
          open={problems.length > 0}
          onClose={() => setProblems([])}
          title={t("This file cannot be opened", "Diese Datei lässt sich nicht öffnen")}
        >
          <div role="alert">
            <p>{t("Nothing was changed.", "Es wurde nichts geändert.")}</p>
            <ul className="plain-list" lang="en">
              {problems.slice(0, 5).map((p) => (
                <li key={p}>{p}</li>
              ))}
              {problems.length > 5 && <li>+ {problems.length - 5}</li>}
            </ul>
          </div>
        </Modal>
        <input
          ref={input}
          type="file"
          hidden
          accept=".json,.yml,.yaml"
          aria-label={t("Set-up file", "Einrichtungsdatei")}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void read(file);
          }}
        />
      </UiContext>
    </Tooltip.Provider>
  );
}
