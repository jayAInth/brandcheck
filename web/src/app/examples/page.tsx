import type { Metadata } from "next";
import { ExamplesPage } from "@/ui/ExamplesPage";

export const metadata: Metadata = { title: "Examples" };

export default function Page() {
  return <ExamplesPage />;
}
