import type { Metadata } from "next";
import { TextsPage } from "@/ui/TextsPage";

export const metadata: Metadata = { title: "Texts" };

export default function Page() {
  return <TextsPage />;
}
