import { readFileSync } from "node:fs";
import { ARAB_HOUSES } from "../../data/perfumes.ts";
import {
  ARAB_LUXURY, HOUSE_GENDERS, PERFUME_GENDERS, SCENTO_HOUSES, SCENTO_NOTES,
} from "../../data/scento.ts";
import { NOTES } from "../../data/notes.ts";
import { normalize } from "../core/text.ts";
import type { Season } from "../core/types.ts";
import { perfumeSlug, type PerfumeInput } from "./ingest.ts";

const CONCENTRATIONS: Record<string, string> = {
  "eau de parfum": "EDP", "eau de toilette": "EDT", "extrait de parfum": "Extrait", parfum: "Parfum",
};
const SEASONS: Record<string, Season> = { spring: "primavera", summer: "verano", autumn: "otono", winter: "invierno" };

/** Filas de un CSV con encabezado, como objetos. Respeta comas, saltos y comillas dobles dentro de un campo entrecomillado. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [[]];
  for (const [, quoted, plain, end] of text.replace(/^\uFEFF/, "").matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    rows.at(-1)!.push(quoted?.replaceAll('""', '"') ?? plain ?? "");
    if (end !== ",") rows.push([]);
  }
  const [head = [], ...body] = rows.filter((r) => r.some(Boolean));
  return body.map((r) => Object.fromEntries(head.map((name, i) => [name, r[i] ?? ""])));
}

const byEnglishName = new Map(Object.entries(NOTES).map(([slug, [, english]]) => [normalize(english), slug]));
const noteSlug = (name: string) => SCENTO_NOTES[name] ?? byEnglishName.get(normalize(name));

/** Traduce el catálogo de Scento al formato de la app. Si trae algo que no se sabe traducir, lo dice todo junto. */
export function readScento(csv: string): PerfumeInput[] {
  const unknown = new Set<string>();
  const list = (cell: string, translate: (name: string) => string | undefined) => {
    const found = cell.split(";").map((name) => name.trim()).filter(Boolean).flatMap((name) => {
      const value = translate(name);
      if (!value) unknown.add(name);
      return value ?? [];
    });
    return [...new Set(found)];
  };
  const perfumes = parseCsv(csv).map((row): PerfumeInput => {
    const house = SCENTO_HOUSES[row.house!] ?? row.house!;
    // Algunos nombres vienen con un «:» suelto al final, y «INTENSE» en mayúsculas.
    const name = row.name!.replace(/\s*:\s*$/, "").replace(/^INTENSE\b/, "Intense");
    const slug = perfumeSlug(house, name);
    return {
      house,
      country: ARAB_HOUSES[house] ?? ARAB_LUXURY[house],
      isArab: house in ARAB_HOUSES,
      name,
      concentration: list(row.concentration!, (c) => CONCENTRATIONS[c])[0],
      gender: slug in PERFUME_GENDERS ? PERFUME_GENDERS[slug] : HOUSE_GENDERS[house],
      notes: { top: list(row.top_notes!, noteSlug), heart: list(row.heart_notes!, noteSlug), base: list(row.base_notes!, noteSlug) },
      seasons: list(row.seasons!, (s) => SEASONS[s]) as Season[],
      verified: true,
      source: row.page_url!,
    };
  });
  if (unknown.size > 0) {
    throw new Error(`Al catálogo de Scento le falta traducción en data/scento.ts o data/notes.ts: ${[...unknown].join(", ")}`);
  }
  return perfumes;
}

export const loadScento = () => readScento(readFileSync(new URL("../../data/scento-perfume-notes.csv", import.meta.url), "utf8"));
