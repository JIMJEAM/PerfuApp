import { readFileSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { ARAB_PERFUMES } from "../../data/arab-perfumes.ts";
import { DUPES, SOURCES } from "../../data/dupes.ts";
import { ARAB_HOUSES, PERFUMES } from "../../data/perfumes.ts";
import { HIDDEN, VIDEOS } from "../../data/videos.ts";
import { slugify } from "../core/text.ts";
import { linkKnownVideos, restoreAdded } from "./added-store.ts";
import { brandInput, loadBrands } from "./brands.ts";
import { catalogChanged, transaction } from "./db.ts";
import { insertNotes, type PerfumeInput, perfumeSlug, upsertPerfume } from "./ingest.ts";
import { queueUnreviewed } from "./moderation.ts";
import { loadScento } from "./scento.ts";
import { parseVideoUrl, youtubeThumbnail } from "./videos/links.ts";
import { deleteUnusedVideos, linkVideo } from "./videos/store.ts";

/** Ficha → página que publica su foto y direcciones de las fotos. Lo escribe `npm run perfumes:fotos`. */
type Photos = Record<string, { page: string; images: string[] }>;
const loadPhotos = () => JSON.parse(readFileSync(new URL("../../data/photos.json", import.meta.url), "utf8")) as Photos;

function videoLink(url: string) {
  const link = parseVideoUrl(url);
  if (!link) throw new Error(`Enlace de video no reconocido en data/videos.ts: ${url}`);
  return link;
}

const words = (list: string) => list.split(" ").filter(Boolean);

/** Las fichas de `data/`, por slug. Lo escrito a mano manda; luego Scento, y de las marcas entra lo que falta. */
function dataPerfumes(brands: ReturnType<typeof loadBrands>): Map<string, PerfumeInput> {
  const perfumes = new Map<string, PerfumeInput>();
  for (const p of PERFUMES) {
    perfumes.set(perfumeSlug(p.house, p.name), {
      house: p.house,
      country: ARAB_HOUSES[p.house],
      isArab: p.house in ARAB_HOUSES,
      name: p.name,
      nameAr: p.ar,
      year: p.year,
      concentration: p.concentration,
      gender: p.gender,
      notes: { top: words(p.top), heart: words(p.heart), base: words(p.base) },
      seasons: p.seasons,
      verified: !p.unverified,
      source: "editorial",
    });
  }
  for (const p of ARAB_PERFUMES) {
    perfumes.set(perfumeSlug(p.house, p.name), {
      house: p.house,
      country: ARAB_HOUSES[p.house],
      isArab: true,
      name: p.name,
      year: p.year,
      gender: p.gender,
      notes: { top: words(p.top), heart: words(p.heart), base: words(p.base) },
      seasons: [],
      verified: !p.unverified,
      source: p.source,
    });
  }
  for (const p of [...loadScento(), ...brands.map(brandInput)]) {
    const slug = perfumeSlug(p.house, p.name);
    if (!perfumes.has(slug)) perfumes.set(slug, p);
  }
  return perfumes;
}

/** Idempotente: actualiza el catálogo editorial sin tocar cuentas, reseñas, votos ni los videos que llegaron por otra vía. */
export function seedDatabase(db: DatabaseSync): { perfumes: number; dupes: number; videos: number } {
  return transaction(db, () => {
    insertNotes(db);
    const brands = loadBrands();
    const perfumes = dataPerfumes(brands);
    // De sus casas también mandan los archivos, aunque antes se escribieran en el panel: `upsertPerfume` solo suma.
    const houses = new Map([...perfumes.values()].reverse().map((p) => [slugify(p.house), p.house]));
    const reset = db.prepare("UPDATE houses SET name = ?, is_arab = 0, country = NULL WHERE slug = ?");
    for (const [slug, name] of houses) reset.run(name, slug);
    for (const p of perfumes.values()) upsertPerfume(db, p);

    const find = db.prepare("SELECT id FROM perfumes WHERE slug = ?");
    const idOf = (slug: string) => {
      const row = find.get(slug) as { id: number } | undefined;
      if (!row) throw new Error(`Los datos citan un perfume que no existe: ${slug}`);
      return row.id;
    };

    const photos: Photos = loadPhotos();
    // Las de `photos.json` van primero; las del catálogo de la marca, después, cada una con su página.
    const sets = [...Object.entries(photos), ...brands.map((p) => [perfumeSlug(p.house, p.name), { page: p.source, images: p.images }] as const)];
    db.exec("DELETE FROM perfume_photos;");
    const addPhoto = db.prepare("INSERT INTO perfume_photos (perfume_id, position, url, page) VALUES (?, ?, ?, ?)");
    const placed = new Map<string, number>();
    for (const [slug, { page, images }] of sets) {
      for (const url of images) {
        const position = placed.get(slug) ?? 0;
        addPhoto.run(idOf(slug), position, url, page);
        placed.set(slug, position + 1);
      }
    }

    // Las listas del archivo mandan: la cita o el video que ya no está en ellas se quita.
    db.exec("DELETE FROM dupe_sources;");
    const addSource = db.prepare(
      "INSERT INTO dupe_sources (original_id, dupe_id, source_name, source_url) VALUES (?, ?, ?, ?)",
    );
    for (const [original, dupe, sources] of DUPES) {
      for (const key of sources) {
        addSource.run(idOf(original), idOf(dupe), SOURCES[key].name, SOURCES[key].url);
      }
    }

    restoreAdded(db, perfumes);

    queueUnreviewed(db);
    db.exec("DELETE FROM perfume_videos WHERE origin = 'curado'; DELETE FROM hidden_videos;");
    const hide = db.prepare("INSERT OR IGNORE INTO hidden_videos (platform, external_id) VALUES (?, ?)");
    for (const { platform, externalId } of HIDDEN.map(videoLink)) hide.run(platform, externalId);
    VIDEOS.forEach(([url, channel, date, title, perfumes], position) => {
      const link = videoLink(url);
      for (const slug of perfumes) {
        linkVideo(db, idOf(slug), "curado", position, {
          ...link,
          title,
          channel,
          thumbnail: link.platform === "youtube" ? youtubeThumbnail(link.externalId) : null,
          durationS: null,
          publishedAt: date ? Date.parse(date) : link.publishedAt,
          language: "es",
        });
      }
    });
    linkKnownVideos(db);
    deleteUnusedVideos(db);
    catalogChanged(db);
    return { perfumes: perfumes.size, dupes: DUPES.length, videos: VIDEOS.length };
  });
}
