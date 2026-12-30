import type { Metadata } from "next";
import { PrivacyPage } from "@/ui/PrivacyPage";

export const metadata: Metadata = { title: "Privacy" };

export default function Page() {
  return <PrivacyPage />;
}
