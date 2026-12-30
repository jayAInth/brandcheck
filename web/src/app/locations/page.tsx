import type { Metadata } from "next";
import { LocationsPage } from "@/ui/LocationsPage";

export const metadata: Metadata = { title: "Locations" };

export default function Page() {
  return <LocationsPage />;
}
