import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/inter";
import { Shell } from "@/ui/Shell";
import "./styles/base.css";
import "./styles/controls.css";
import "./styles/shell.css";
import "./styles/lists.css";
import "./styles/editor.css";

const title = "Brandcheck: does every location follow your brand rules?";
const description =
  "Set up your brand rules, paste what your locations published, and see what to fix where. Works in your browser, in English and German, without an account.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || "https://brandcheck.amplify.app"),
  title: { default: title, template: "%s | Brandcheck" },
  description,
  openGraph: { title, description, type: "website", siteName: "Brandcheck" },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f6" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0c" },
  ],
};

/** Runs before the first paint, or a dark page would flash white. */
const THEME = `try{var t=JSON.parse(localStorage.getItem("brandcheck:theme"));if(t)document.documentElement.dataset.theme=t}catch{}`;

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME }} />
      </head>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
