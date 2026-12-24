import type { DatabaseSync } from "node:sqlite";
import { languageOf } from "./language.ts";
import { arrange } from "./order.ts";
import type { Platform, ShortVideo } from "./types.ts";

/** curado: `data/videos.ts`. canal: canales que se siguen. importado: listas de enlaces. */
type LinkOrigin = "curado" | "canal" | "importado" | "busqueda";
/** comunidad: lo que sugirió la gente y ya se publicó. */
export type VideoOrigin = LinkOrigin | "comunidad";

/** Si un video llega por dos vías, se queda con la que más garantiza. */
const REPLACES: Record<LinkOrigin, VideoOrigin[]> = {
  busqueda: ["comunidad"],
  canal: ["busqueda", "comunidad"],
  importado: ["busqueda", "comunidad"],
  curado: ["busqueda", "comunidad", "canal", "importado"],
};

/** YouTube exige renovar o borrar en 30 días lo que se guarda de su API. */
const KEEP_FOR = 30 * 86_400_000;

export interface StoredVideo extends ShortVideo {
  origin: VideoOrigin;
}

type VideoId = Pick<ShortVideo, "platform" | "externalId">;

/**
 * Las versiones sin moderación guardaban las sugerencias en `perfume_videos` como «comunidad», y durante un despliegue
 * aún pueden hacerlo. Nadie las revisó: ninguna consulta las cuenta.
 */
const LINKED = "pv.origin <> 'comunidad'";

/** Si el video está en la ficha porque lo trajo el catálogo, un canal, una lista o la búsqueda. */
export const isLinked = (db: DatabaseSync, perfumeId: number, { platform, externalId }: VideoId) =>
  db
    .prepare(
      `SELECT 1 FROM perfume_videos pv JOIN videos v ON v.id = pv.video_id
       WHERE pv.perfume_id = ? AND v.platform = ? AND v.external_id = ? AND ${LINKED}`,
    )
    .get(perfumeId, platform, externalId) !== undefined;

/** Su título, si lo trajo el catálogo, un canal, una lista o la búsqueda. El que escribió alguien al sugerirlo no vale como revisado. */
export const knownTitle = (db: DatabaseSync, { platform, externalId }: VideoId) =>
  db
    .prepare(
      `SELECT title FROM videos v WHERE platform = ? AND external_id = ?
         AND EXISTS (SELECT 1 FROM perfume_videos pv WHERE pv.video_id = v.id AND ${LINKED})`,
    )
    .get(platform, externalId)?.title as string | undefined;

export const isHidden = (db: DatabaseSync, { platform, externalId }: VideoId) =>
  db.prepare("SELECT 1 FROM hidden_videos WHERE platform = ? AND external_id = ?").get(platform, externalId) !== undefined;

/** Guarda el video y lo pone en la ficha del perfume. Falso si está en la lista de los que no deben salir. */
export function linkVideo(
  db: DatabaseSync, perfumeId: number, origin: LinkOrigin, position: number, video: ShortVideo,
): boolean {
  if (isHidden(db, video)) return false;
  // No se pisa el título que se escribió a mano en `data/videos.ts`: solo se completan los datos que falten.
  const keep =
    origin !== "curado" &&
    db
      .prepare(
        `SELECT 1 FROM videos v JOIN perfume_videos pv ON pv.video_id = v.id AND pv.origin = 'curado'
         WHERE v.platform = ? AND v.external_id = ?`,
      )
      .get(video.platform, video.externalId) !== undefined;
  const [first, second] = keep ? ["videos", "excluded"] : ["excluded", "videos"];
  const merged = ["channel", "thumbnail", "duration_s", "published_at"]
    .map((column) => `${column} = COALESCE(${first}.${column}, ${second}.${column})`)
    .join(", ");
  const { id } = db
    .prepare(
      `INSERT INTO videos (platform, external_id, url, title, channel, thumbnail, duration_s, published_at, language)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(platform, external_id) DO UPDATE SET title = ${first}.title, ${merged},
         -- Lo que ya se sabe que está en español no deja de estarlo porque otra fuente diga otra cosa.
         language = CASE WHEN videos.language = 'es' THEN 'es' ELSE COALESCE(excluded.language, videos.language) END
       RETURNING id`,
    )
    .get(
      video.platform, video.externalId, video.url, video.title, video.channel, video.thumbnail, video.durationS,
      video.publishedAt, languageOf(video.title, video.language),
    ) as { id: number };
  db.prepare(
    `INSERT INTO perfume_videos (perfume_id, video_id, origin, position, added_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT DO UPDATE SET position = excluded.position, added_at = excluded.added_at, origin = excluded.origin
       WHERE origin = excluded.origin OR origin IN (SELECT value FROM json_each(?))`,
  ).run(perfumeId, id, origin, position, Date.now(), JSON.stringify(REPLACES[origin]));
  return true;
}

/** Borra los videos que ya no están en ninguna ficha y los que se marcaron para no salir. */
export function deleteUnusedVideos(db: DatabaseSync): void {
  db.exec(`DELETE FROM videos WHERE id NOT IN (SELECT video_id FROM perfume_videos)
    OR (platform, external_id) IN (SELECT platform, external_id FROM hidden_videos)`);
}

/** Olvida lo que trajeron la búsqueda y los canales y nadie ha renovado en 30 días. No toca lo demás. */
export function purgeStale(db: DatabaseSync): void {
  const { changes } = db
    .prepare("DELETE FROM perfume_videos WHERE origin IN ('busqueda', 'canal') AND added_at < ?")
    .run(Date.now() - KEEP_FOR);
  if (changes) deleteUnusedVideos(db);
}

const COLUMNS =
  "v.platform, v.external_id, v.url, v.title, v.channel, v.thumbnail, v.duration_s, v.published_at, v.language, pv.origin";

const toVideo = (r: Record<string, unknown>): StoredVideo => ({
  platform: r.platform as Platform, externalId: r.external_id as string, url: r.url as string,
  title: r.title as string, channel: r.channel as string | null, thumbnail: r.thumbnail as string | null,
  durationS: r.duration_s as number | null, publishedAt: r.published_at as number | null,
  language: r.language as string | null, origin: r.origin as VideoOrigin,
});

/** Los videos de una ficha. Cada origen tiene su cupo, para que una búsqueda abundante no tape lo que eligió o sugirió alguien. */
export function listVideos(db: DatabaseSync, perfumeId: number, perOrigin = 16): StoredVideo[] {
  const rows = db
    .prepare(
      `WITH ranked AS (
         SELECT pv.*, ROW_NUMBER() OVER (
           PARTITION BY pv.origin ORDER BY CASE pv.origin
             WHEN 'canal' THEN -COALESCE(v.published_at, 0)
             WHEN 'importado' THEN -COALESCE(v.published_at, 0)
             ELSE pv.position END, pv.video_id
         ) AS place
         FROM perfume_videos pv JOIN videos v ON v.id = pv.video_id WHERE pv.perfume_id = ? AND ${LINKED}
       )
       SELECT ${COLUMNS} FROM ranked pv JOIN videos v ON v.id = pv.video_id WHERE pv.place <= ?
       ORDER BY pv.place, pv.video_id`,
    )
    .all(perfumeId, perOrigin)
    .map(toVideo);
  // Lo que sugiere la gente va al final, con el título que se leyó al publicarlo.
  // Solo se descartan las que ya salen arriba: la que además trajo la búsqueda, pero fuera de su cupo, no se vería en ningún lado.
  const shown = new Set(rows.map((v) => `${v.platform} ${v.externalId}`));
  const suggested = publishedSuggestions(db, perfumeId, perOrigin + rows.length).filter((v) => !shown.has(`${v.platform} ${v.externalId}`));
  return [...arrange(rows), ...arrange(suggested.slice(0, perOrigin))];
}

function publishedSuggestions(db: DatabaseSync, perfumeId: number, limit: number): StoredVideo[] {
  return db
    .prepare(
      `SELECT video FROM video_suggestions
       WHERE perfume_id = ? AND state = 'publicada'
         AND (platform, external_id) NOT IN (SELECT platform, external_id FROM hidden_videos)
       ORDER BY created_at DESC, id LIMIT ?`,
    )
    .all(perfumeId, limit)
    .map((row) => {
      const video = JSON.parse(row.video as string) as ShortVideo;
      return { ...video, language: languageOf(video.title, video.language), origin: "comunidad" };
    });
}

/** Lo más nuevo de cada red, para la portada. Lo que sugiere la gente se queda en la ficha: su título lo escribió ella. */
export function latestVideos(db: DatabaseSync, limit: number): StoredVideo[] {
  const rows = db
    .prepare(
      `WITH ranked AS (
         SELECT v.id, MIN(pv.origin) AS origin, ROW_NUMBER() OVER (
           PARTITION BY v.platform ORDER BY v.language IS 'es' DESC, v.published_at DESC NULLS LAST, v.id
         ) AS place
         FROM videos v JOIN perfume_videos pv ON pv.video_id = v.id AND ${LINKED} GROUP BY v.id
       )
       SELECT ${COLUMNS} FROM ranked pv JOIN videos v ON v.id = pv.id WHERE pv.place <= ? ORDER BY pv.place`,
    )
    .all(limit);
  return arrange(rows.map(toVideo)).slice(0, limit);
}
