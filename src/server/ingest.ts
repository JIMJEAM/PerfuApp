import type { DatabaseSync } from "node:sqlite";
import { deriveAccords } from "../core/accords.ts";
import { normalize, slugify } from "../core/text.ts";
import type { Gender, Layer, Season } from "../core/types.ts";
import { ALIASES } from "../../data/aliases.ts";
import { NOTES } from "../../data/notes.ts";

export interface PerfumeInput {
  house: string;
  country?: string | undefined;
  isArab: boolean;
  name: string;
  nameAr?: string | undefined;
  year?: number | undefined;
  concentration?: string | undefined;
  gender?: Gender | null | undefined;
  /** Slugs de `data/notes.ts` por capa. */
  notes: Record<Layer, string[]>;
  seasons: Season[];
  verified: boolean;
  /** «editorial» o la página de donde salieron las notas, que se cita en la ficha. */
  source: string;
}

export const perfumeSlug = (house: string, name: string) => slugify(`${house} ${name}`);

/** Todas las formas en que se puede escribir el nombre al buscarlo: «Li'chi» y «Lichi», «9 PM» y «9pm», y sus apodos. */
function searchableName(slug: string, name: string, nameAr?: string): string {
  const forms = [
    name, name.replace(/['’.]/g, ""), name.replace(/(\d)\s+(?=\p{L})/gu, "$1"), name.replace(/(\d)(?=\p{L})/gu, "$1 "),
    nameAr ?? "", ...(ALIASES[slug]?.names ?? []),
  ];
  return [...new Set(normalize(forms.join(" ")).split(" "))].join(" ");
}

export function insertNotes(db: DatabaseSync): void {
  const insert = db.prepare(
    "INSERT INTO notes (slug, label) VALUES (?, ?) ON CONFLICT(slug) DO UPDATE SET label = excluded.label",
  );
  for (const [slug, [label]] of Object.entries(NOTES)) insert.run(slug, label);
}

/** Crea o actualiza un perfume y todo lo derivado (acordes e índice de búsqueda). */
export function upsertPerfume(db: DatabaseSync, input: PerfumeInput): number {
  const slug = perfumeSlug(input.house, input.name);
  const house = db
    .prepare(
      `INSERT INTO houses (slug, name, country, is_arab) VALUES (?, ?, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET country = COALESCE(excluded.country, country), is_arab = MAX(is_arab, excluded.is_arab)
       RETURNING id`,
    )
    .get(slugify(input.house), input.house, input.country ?? null, Number(input.isArab)) as { id: number };

  const { id } = db
    .prepare(
      `INSERT INTO perfumes (slug, house_id, name, name_ar, year, concentration, gender, notes_verified, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET house_id = excluded.house_id, name = excluded.name, name_ar = excluded.name_ar, year = excluded.year,
         concentration = excluded.concentration, gender = excluded.gender,
         notes_verified = excluded.notes_verified, source = excluded.source
       RETURNING id`,
    )
    .get(
      slug, house.id, input.name, input.nameAr ?? null, input.year ?? null, input.concentration ?? null,
      input.gender ?? null, Number(input.verified), input.source,
    ) as { id: number };

  for (const table of ["perfume_notes", "perfume_accords", "perfume_seasons"]) {
    db.prepare(`DELETE FROM ${table} WHERE perfume_id = ?`).run(id);
  }

  const noteId = db.prepare("SELECT id FROM notes WHERE slug = ?");
  const addNote = db.prepare(
    "INSERT OR IGNORE INTO perfume_notes (perfume_id, note_id, layer, position) VALUES (?, ?, ?, ?)",
  );
  const forAccords: { layer: Layer; accords: Record<string, number> }[] = [];
  const labels: string[] = [];
  for (const layer of ["top", "heart", "base"] as const) {
    input.notes[layer].forEach((noteSlug, position) => {
      const definition = NOTES[noteSlug];
      if (!definition) throw new Error(`Nota desconocida «${noteSlug}» en ${slug}`);
      addNote.run(id, (noteId.get(noteSlug) as { id: number }).id, layer, position);
      forAccords.push({ layer, accords: definition[2] });
      // En los dos idiomas: hay quien busca «vanilla» y quien busca «vainilla».
      labels.push(definition[0], definition[1]);
    });
  }

  const addAccord = db.prepare("INSERT INTO perfume_accords (perfume_id, accord, weight) VALUES (?, ?, ?)");
  for (const accord of deriveAccords(forAccords)) addAccord.run(id, accord.id, accord.weight);
  const addSeason = db.prepare("INSERT OR IGNORE INTO perfume_seasons (perfume_id, season) VALUES (?, ?)");
  for (const season of input.seasons) addSeason.run(id, season);

  db.prepare("DELETE FROM perfume_search WHERE rowid = ?").run(id);
  db.prepare("INSERT INTO perfume_search (rowid, name, house, notes) VALUES (?, ?, ?, ?)").run(
    // Mismo tratamiento que la consulta: el árabe «أسد» se busca sin la hamza.
    id, searchableName(slug, input.name, input.nameAr), normalize(input.house), normalize([...new Set(labels)].join(" ")),
  );
  return id;
}
