"use client";
/** What the frame offers to every page: dialogs that open from anywhere, search, and the menu. */
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";

export type DialogName = "text" | "texts" | "locations";

export interface Ui {
  openDialog: (d: DialogName) => void;
  openSearch: () => void;
  /** Shows the sidebar, which is hidden on small screens or was folded away. */
  showMenu: () => void;
  menuHidden: boolean;
  saveFile: () => void;
  openFile: () => void;
}
export const UiContext = createContext<Ui | null>(null);
export const useUi = () => useContext(UiContext)!;

/** What is open is in the part after #, which browsers never send to a server. */
export function useHash() {
  const [hash, setHash] = useState("");
  useEffect(() => {
    const read = () => setHash(decodeURIComponent(window.location.hash.slice(1)));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  // A row that was opened from the search can be far down in its list.
  useEffect(() => {
    if (!hash) return;
    const timer = setTimeout(() =>
      document.querySelector("a.row[aria-current]")?.scrollIntoView({ block: "nearest" }),
    );
    return () => clearTimeout(timer);
  }, [hash]);
  return hash;
}
export const setHash = (id: string) => {
  window.location.hash = encodeURIComponent(id);
};

/** Opens a page, also when only the part after # is new. */
export function useGo() {
  const router = useRouter();
  const path = usePathname();
  return (href: string) => {
    const [page, hash = ""] = href.split("#");
    if (page === path) setHash(hash);
    else router.push(href);
  };
}
