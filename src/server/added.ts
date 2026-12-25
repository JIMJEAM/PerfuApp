import type { DatabaseSync } from "node:sqlite";
import { editDistance, slugify } from "../core/text.ts";
import { type AboutHouse, type AddedPerfume, citePairs, putAdded, uncitePairs } from "./added-store.ts";
import { getCards, type PerfumeCard } from "./catalog.ts";
import { catalogChanged, getDb, reloadCatalog, transaction } from "./db.ts";
import { perfumeSlug } from "./ingest.ts";
import { catalogEntries, perfumesIn } from "./videos/match.ts";
import { deleteUnusedVideos } from "./videos/store.ts";

/** El original al que imita o, si no es árabe, el que lo imita a él; y la página que lo dice. */
export interface Pair {
  id: number;
  url: string;
}

export interface House extends AboutHouse {
  name: string;
  /** Trae perfumes de `data/`, que ya dicen si es árabe. Lo de las demás se corrige en el panel. */
  settled: boolean;
}

export function listHouses(): House[] {
  const rows = getDb()
    .prepare(
      `SELECT name, is_arab, country, EXISTS (
         SELECT 1 FROM perfumes p WHERE p.house_id = h.id AND p.id NOT IN (SELECT perfume_id FROM added_perfumes WHERE in_data = 0)
       ) AS settled FROM houses h ORDER BY name`,
    )
    .all() as { name: string; is_arab: number; country: string | null; settled: number }[];
  return rows.map((h) => ({ name: h.name, isArab: h.is_arab === 1, country: h.country, settled: h.settled === 1 }));
}

export const isAdded = (id: number): boolean => getDb().prepare("SELECT 1 FROM added_perfumes WHERE perfume_id = ?").get(id) !== undefined;

/** Los agregados desde el panel, el último primero. */
export function listAdded(): PerfumeCard[] {
  const ids = getDb().prepare("SELECT perfume_id FROM added_perfumes ORDER BY perfume_id DESC").all().map((r) => r.perfume_id as number);
  const cards = getCards(ids);
  return ids.map((id) => cards.get(id)!);
}

export interface Added {
  id: number;
  perfume: AddedPerfume;
  pair: { perfume: PerfumeCard; url: string } | null;
  /** También viene en `data/`: si se borra de aquí, queda esa ficha. */
  inData: boolean;
}

export function getAdded(slug: string): Added | null {
  const row = getDb()
    .prepare("SELECT a.* FROM added_perfumes a JOIN perfumes p ON p.id = a.perfume_id WHERE p.slug = ?")
    .get(slug) as { perfume_id: number; data: string; pair_id: number | null; pair_url: string; in_data: number } | undefined;
  if (!row) return null;
  const other = row.pair_id === null ? undefined : getCards([row.pair_id]).get(row.pair_id);
  return {
    id: row.perfume_id,
    perfume: JSON.parse(row.data) as AddedPerfume,
    pair: other ? { perfume: other, url: row.pair_url } : null,
    inData: row.in_data === 1,
  };
}

export interface Twin {
  slug: string;
  name: string;
  /** Es el mismo perfume. Si no, solo se llama casi igual. */
  same: boolean;
}

/** El perfume del catálogo que ya se llama así, o casi: «9 PM» y «9pm», «Qahwa» y «Qahwah». */
function findTwin(db: DatabaseSync, id: number | null, { house, name }: AddedPerfume): Twin | null {
  const others = db
    .prepare(
      `SELECT p.slug, p.name FROM perfumes p JOIN houses h ON h.id = p.house_id
       WHERE (h.slug = ? OR p.slug = ?) AND p.id IS NOT ?`,
    )
    .all(slugify(house), perfumeSlug(house, name), id) as { slug: string; name: string }[];
  const tight = (label: string) => slugify(label).replaceAll("-", "");
  const mine = tight(name);
  const same = others.find((p) => p.slug === perfumeSlug(house, name) || tight(p.name) === mine);
  if (same) return { ...same, same: true };
  const near = mine.length > 4 ? others.find((p) => editDistance(tight(p.name), mine, 2) <= 2) : undefined;
  return near ? { ...near, same: false } : null;
}

/** Los canales y las listas pudieron traer ya videos suyos, a la ficha de otro: «Asad Elixir» habla también de «Asad». */
function linkKnownVideos(db: DatabaseSync, id: number): void {
  const catalog = catalogEntries(db);
  const own = catalog.filter((p) => p.id === id);
  const copy = db.prepare(
    `INSERT OR IGNORE INTO perfume_videos (perfume_id, video_id, origin, position, added_at)
     SELECT ?, video_id, origin, position, added_at FROM perfume_videos WHERE video_id = ? AND origin IN ('canal', 'importado') LIMIT 1`,
  );
  const videos = db
    .prepare("SELECT id, title FROM videos WHERE id IN (SELECT video_id FROM perfume_videos WHERE origin IN ('canal', 'importado'))")
    .all() as { id: number; title: string }[];
  for (const video of videos) {
    if (perfumesIn(video.title, own).length > 0 && perfumesIn(video.title, catalog).some((p) => p.id === id)) copy.run(id, video.id);
  }
}

/** Con otro nombre, los videos que hablaban del de antes pasan a quien nombren ahora. Si no nombran a nadie, se quedan. */
function passVideosOn(db: DatabaseSync, id: number): void {
  const catalog = catalogEntries(db);
  const videos = db
    .prepare("SELECT v.id, v.title FROM videos v JOIN perfume_videos pv ON pv.video_id = v.id WHERE pv.perfume_id = ? AND pv.origin IN ('canal', 'importado')")
    .all(id) as { id: number; title: string }[];
  const copy = db.prepare(
    `INSERT OR IGNORE INTO perfume_videos (perfume_id, video_id, origin, position, added_at)
     SELECT ?, video_id, origin, position, added_at FROM perfume_videos WHERE perfume_id = ? AND video_id = ?`,
  );
  const drop = db.prepare("DELETE FROM perfume_videos WHERE perfume_id = ? AND video_id = ?");
  for (const video of videos) {
    const named = perfumesIn(video.title, catalog).map((p) => p.id);
    if (named.length === 0 || named.includes(id)) continue;
    for (const other of named) copy.run(other, id, video.id);
    drop.run(id, video.id);
  }
}

const deleteEmptyHouses = (db: DatabaseSync) => db.exec("DELETE FROM houses WHERE id NOT IN (SELECT house_id FROM perfumes)");

export type Saved = { slug: string } | { twin: Twin } | { problem: "casa" | "par" | "borrado" };

interface SaveOptions {
  /** El que se corrige, como se llamaba al abrir el formulario. */
  slug?: string | null;
  /** Hace falta si la casa no es de `data/`. */
  about?: AboutHouse | undefined;
  pair?: Pair | null;
  /** Quien lo escribe ya dijo que no es el que se llama casi igual. */
  different?: boolean;
}

/** Agrega un perfume o corrige uno agregado antes, que conserva sus reseñas aunque cambie de nombre. */
export function saveAdded(perfume: AddedPerfume, { slug = null, about, pair = null, different = false }: SaveOptions = {}): Saved {
  const db = getDb();
  return transaction(db, (): Saved => {
    const before = slug === null ? null : getAdded(slug);
    if (slug !== null && !before) return { problem: "borrado" };
    const known = listHouses().find((h) => h.settled && slugify(h.name) === slugify(perfume.house));
    const house = known ?? about;
    if (!house) return { problem: "casa" };
    const written = { ...perfume, house: known?.name ?? perfume.house };
    const newSlug = perfumeSlug(written.house, written.name);
    const twin = findTwin(db, before?.id ?? null, written);
    if (twin && (twin.same || !(different || newSlug === slug))) return { twin };
    const other = pair && getCards([pair.id]).get(pair.id);
    if (pair && (!other || other.isArab === house.isArab)) return { problem: "par" };

    uncitePairs(db);
    const renamed = before !== null && newSlug !== slug;
    if (renamed) {
      db.prepare("UPDATE perfumes SET slug = ? WHERE id = ?").run(newSlug, before.id);
      // Se buscaron con el nombre de antes.
      db.prepare("DELETE FROM perfume_videos WHERE perfume_id = ? AND origin = 'busqueda'").run(before.id);
      db.prepare("DELETE FROM video_fetches WHERE perfume_id = ?").run(before.id);
    }
    const id = putAdded(db, written, house);
    if (!known) {
      db.prepare("UPDATE houses SET name = ?, is_arab = ?, country = ? WHERE slug = ?")
        .run(written.house, Number(house.isArab), house.country, slugify(written.house));
    }
    db.prepare(
      `INSERT INTO added_perfumes (perfume_id, data, pair_id, pair_url) VALUES (?, ?, ?, ?)
       ON CONFLICT (perfume_id) DO UPDATE SET data = excluded.data, pair_id = excluded.pair_id, pair_url = excluded.pair_url`,
    ).run(id, JSON.stringify(written), pair?.id ?? null, pair?.url ?? null);
    citePairs(db);
    deleteEmptyHouses(db);
    linkKnownVideos(db, id);
    // Vuelve la ficha de `data/` que ocupaba.
    if (renamed && before.inData) reloadCatalog();
    if (renamed) passVideosOn(db, id);
    deleteUnusedVideos(db);
    catalogChanged(db);
    return { slug: newSlug };
  });
}

/**
 * Borra uno agregado desde el panel, con sus reseñas y su sitio en las colecciones. Si también está en `data/`, queda esa
 * ficha con todo eso.
 */
export function removeAdded(slug: string): void {
  const db = getDb();
  transaction(db, () => {
    const added = getAdded(slug);
    if (!added) return;
    if (added.inData) {
      db.prepare("DELETE FROM added_perfumes WHERE perfume_id = ?").run(added.id);
      reloadCatalog();
      return;
    }
    db.prepare("DELETE FROM perfume_search WHERE rowid = ?").run(added.id);
    // El siguiente perfume puede estrenar este mismo número: que no herede sus búsquedas de videos.
    db.prepare("DELETE FROM video_fetches WHERE perfume_id = ?").run(added.id);
    db.prepare("DELETE FROM perfumes WHERE id = ?").run(added.id);
    deleteEmptyHouses(db);
    deleteUnusedVideos(db);
    catalogChanged(db);
  });
}
