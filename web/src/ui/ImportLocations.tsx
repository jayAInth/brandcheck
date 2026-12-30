"use client";
import type { Location } from "@/engine/types";
import { change, useStore } from "@/setup/store";
import { LOCATION_FIELDS, readLocations } from "@/setup/table";
import { plural } from "@/setup/words";
import { addLocations } from "@/setup/work";
import { Button, Modal } from "./kit";
import { Skipped, TableInput } from "./TableInput";

export type Cell = "name" | "street" | "postcode" | "city" | "phone" | "email" | "legal_name";
export const CELLS: Cell[] = ["name", "street", "postcode", "city", "phone", "email", "legal_name"];
export const valuesOf = (p: Location): Record<Cell, string> => ({
  name: p.name,
  street: p.street,
  postcode: p.postcode,
  city: p.city,
  phone: p.phones.join(", "),
  email: p.emails.join(", "),
  legal_name: p.legal_name,
});

export function useCellNames(): Record<Cell | "lang", string> {
  const { t } = useStore();
  return {
    name: t("Name", "Name"),
    street: t("Street and number", "Straße und Nummer"),
    postcode: t("Postcode", "PLZ"),
    city: t("City", "Ort"),
    phone: t("Phone", "Telefon"),
    email: t("Email", "E-Mail"),
    legal_name: t("Company name", "Firmenname"),
    lang: t("Language", "Sprache"),
  };
}

export function ImportLocations({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, lang } = useStore();
  const names = useCellNames();
  return (
    <Modal open={open} onClose={onClose} title={t("Import locations", "Standorte importieren")}>
      <TableInput
        fields={LOCATION_FIELDS}
        names={names}
        required="name"
        hint={t(
          "Copy the rows with their headings and paste them here. Nothing leaves your browser.",
          "Zeilen mit Überschriften kopieren und hier einfügen. Nichts verlässt Ihren Browser.",
        )}
      >
        {({ rows, match, first }) => {
          const read = readLocations(rows, match, first, t);
          const n = read.locations.length;
          return (
            <>
              <Skipped problems={read.problems} />
              <Button
                look="primary"
                disabled={!n}
                onClick={() => {
                  change(
                    (w) => addLocations(w, read.locations, lang),
                    t(
                      `${plural(n, "row", "rows")} added or updated.`,
                      `${plural(n, "Zeile", "Zeilen")} übernommen.`,
                    ),
                  );
                  onClose();
                }}
              >
                {t(
                  `Add ${plural(n, "location", "locations")}`,
                  `${plural(n, "Standort", "Standorte")} übernehmen`,
                )}
              </Button>
            </>
          );
        }}
      </TableInput>
    </Modal>
  );
}
