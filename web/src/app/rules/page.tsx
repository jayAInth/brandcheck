import type { Metadata } from "next";
import { RulesPage } from "@/ui/RulesPage";

export const metadata: Metadata = { title: "Rules" };

export default function Page() {
  return <RulesPage />;
}
