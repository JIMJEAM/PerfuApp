import type { DatabaseSync } from "node:sqlite";
import { NOTES } from "../../data/notes.ts";
import { photoCredit } from "../core/credit.ts";
import type { Gender, Layer } from "../core/types.ts";
import { upsertPerfume } from "./ingest.ts";
import { catalogEntries, perfumesIn } from "./videos/match.ts";

/** Un perfume escrito en el panel de quien modera. Se guarda tal cual, como una línea más de `data/`. */
export interface AddedPerfume {
  house: string;
  name: string;
  year?: number | undefined;
  concentration?: string | undefined;
  gender?: Gender | undefined;
  /** Slugs de `data/notes.ts` por capa. */
  notes: Record<Layer, string[]>;
  /** La página de donde salieron las notas. */
  source: string;
  photo?: { url: string; page: string } | undefined;
}

export interface AboutHouse {
  isArab: boolean;
  country: string | null;
}

/** Pone el perfume en el catálogo, con su foto. */
export function putAdded(db: DatabaseSync, perfume: AddedPerfume, about: AboutHouse): number {
  // Una nota puede desaparecer de `data/notes.ts` después de escribirla aquí.
  const known = (layer: Layer) => perfume.notes[layer].filter((slug) => Object.hasOwn(NOTES, slug));
  const notes = { top: known("top"), heart: known("heart"), base: known("base") };
  const id = upsertPerfume(db, {
    ...perfume, country: about.country ?? undefined, isArab: about.isArab, notes, seasons: [],
    verified: Object.values(notes).flat().length > 0,
  });
  db.prepare("DELETE FROM perfume_photos WHERE perfume_id = ?").run(id);
  const { photo } = perfume;
  if (photo) db.prepare("INSERT INTO perfume_photos (perfume_id, position, url, page) VALUES (?, 0, ?, ?)").run(id, photo.url, photo.page);
  return id;
}

/** La página que une a cada agregado con su par, como fila de `dupe_sources`. Si los dos son árabes, o ninguno, no hay qué comparar. */
function citations(db: DatabaseSync): [original: number, dupe: number, name: string, url: string][] {
  const pairs = db
    .prepare(
      `SELECT a.perfume_id AS id, a.pair_id AS other, a.pair_url AS url, h.is_arab FROM added_perfumes a
       JOIN perfumes p ON p.id = a.perfume_id JOIN houses h ON h.id = p.house_id
       JOIN perfumes o ON o.id = a.pair_id JOIN houses oh ON oh.id = o.house_id
       WHERE h.is_arab <> oh.is_arab`,
    )
    .all() as { id: number; other: number; url: string; is_arab: number }[];
  return pairs.map(({ id, other, url, is_arab }) => [is_arab ? other : id, is_arab ? id : other, photoCredit(url), url]);
}

export function citePairs(db: DatabaseSync): void {
  const cite = db.prepare("INSERT OR IGNORE INTO dupe_sources (original_id, dupe_id, source_name, source_url) VALUES (?, ?, ?, ?)");
  for (const row of citations(db)) cite.run(...row);
}

/** Quita lo que puso `citePairs`. Va antes de cambiar un perfume, su par o el lado de su casa, que afecta a todos los suyos. */
export function uncitePairs(db: DatabaseSync): void {
  const remove = db.prepare("DELETE FROM dupe_sources WHERE original_id = ? AND dupe_id = ? AND source_name = ? AND source_url = ?");
  for (const row of citations(db)) remove.run(...row);
}

/**
 * Los videos que ya están en la ficha de otro y nombran también a uno agregado: «Asad Elixir» habla también de «Asad».
 * Busca los de `id` o, al cargar el catálogo, que pone de nuevo los elegidos a mano, los de todos los agregados.
 */
export function linkKnownVideos(db: DatabaseSync, id?: number): void {
  const added = new Set(id === undefined ? db.prepare("SELECT perfume_id FROM added_perfumes").all().map((r) => r.perfume_id as number) : [id]);
  if (added.size === 0) return;
  const catalog = catalogEntries(db);
  const own = catalog.filter((p) => added.has(p.id));
  // Lo que viene de un canal se olvida a los 30 días: si el video llegó también por otra vía, vale esa.
  const copy = db.prepare(
    `INSERT OR IGNORE INTO perfume_videos (perfume_id, video_id, origin, position, added_at)
     SELECT ?, video_id, origin, position, added_at FROM perfume_videos
     WHERE video_id = ? AND origin IN ('curado', 'canal', 'importado') ORDER BY origin = 'canal' LIMIT 1`,
  );
  const videos = db
    .prepare("SELECT id, title FROM videos WHERE id IN (SELECT video_id FROM perfume_videos WHERE origin IN ('curado', 'canal', 'importado'))")
    .all() as { id: number; title: string }[];
  for (const video of videos) {
    if (perfumesIn(video.title, own).length === 0) continue;
    for (const p of perfumesIn(video.title, catalog)) if (added.has(p.id)) copy.run(p.id, video.id);
  }
}

/**
 * Los vuelve a poner al cargar el catálogo, que deja solo las fotos y las fuentes de `data/`. Si uno está también en
 * `data/`, cuyos slugs son `inData`, manda lo que se escribió en el panel.
 */
export function restoreAdded(db: DatabaseSync, inData: { has: (slug: string) => boolean }): void {
  const rows = db
    .prepare(
      `SELECT p.id, p.slug, a.data, h.is_arab, h.country FROM added_perfumes a
       JOIN perfumes p ON p.id = a.perfume_id JOIN houses h ON h.id = p.house_id`,
    )
    .all() as { id: number; slug: string; data: string; is_arab: number; country: string | null }[];
  const mark = db.prepare("UPDATE added_perfumes SET in_data = ? WHERE perfume_id = ?");
  for (const { id, slug, data, is_arab, country } of rows) {
    putAdded(db, JSON.parse(data) as AddedPerfume, { isArab: is_arab === 1, country });
    mark.run(Number(inData.has(slug)), id);
  }
  citePairs(db);
}
