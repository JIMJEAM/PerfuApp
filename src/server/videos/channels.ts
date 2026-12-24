import type { DatabaseSync } from "node:sqlite";
import { CHANNELS } from "../../../data/channels.ts";
import { getDb, transaction } from "../db.ts";
import { feedChannels } from "./feed.ts";
import { catalogEntries, perfumesIn } from "./match.ts";
import { isHidden, linkVideo, purgeStale } from "./store.ts";
import type { ChannelSource, ShortVideo, Upload } from "./types.ts";
import { youtubeChannels } from "./youtube.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Con margen: el reloj pasa cada hora y una revisión de hace 2:59 ya cuenta como de hace 3 horas. */
const MARGIN = 10 * 60_000;
const SCAN_EVERY = 3 * HOUR - MARGIN;
const RETRY_AFTER = HOUR - MARGIN;
/** Lo guardado se vuelve a comprobar antes de cumplir los 30 días en que se borra. */
const RENEW_AFTER = 20 * DAY;
/**
 * Tras tanto tiempo sin revisar un canal se mira también lo de meses atrás. Es lo que va de la renovación a la fecha en
 * que algo se borra: si algo caducó mientras no se podía revisar, así se recupera.
 */
const GAP = 10 * DAY;
/** Si fallan tantos canales seguidos, el problema es de la fuente y no vale la pena insistir. */
const GIVE_UP_AFTER = 3;

export const channelSource = (env: NodeJS.ProcessEnv = process.env): ChannelSource =>
  env.YOUTUBE_API_KEY ? youtubeChannels(env.YOUTUBE_API_KEY) : feedChannels;

export interface ScanOptions {
  source?: ChannelSource;
  channels?: [id: string, name: string][];
  /** Revisa todos ya, sin esperar su turno, y también sus videos de meses atrás. */
  full?: boolean;
}

export interface ScanReport {
  checked: number;
  failed: number;
  added: number;
}

const RENEW_AT_ONCE = 50;


const newSignal = () => AbortSignal.timeout(20_000);

/**
 * ¿Ya está en todas las fichas que le tocan? Los que trajo la búsqueda o sugirió alguien no cuentan: solo se pusieron
 * en el perfume que se buscaba.
 */
function knownVideo(db: DatabaseSync): (id: string) => boolean {
  const find = db.prepare(
    `SELECT 1 FROM videos v JOIN perfume_videos pv ON pv.video_id = v.id AND pv.origin IN ('canal', 'importado', 'curado')
     WHERE v.platform = 'youtube' AND v.external_id = ?`,
  );
  return (externalId) => find.get(externalId) !== undefined;
}

/** Guarda los videos en los perfumes que mencionan y dice cuántos no estaban. */
function save(db: DatabaseSync, videos: ShortVideo[], uploads: Map<string, Upload>): number {
  const catalog = catalogEntries(db);
  const isKnown = knownVideo(db);
  let added = 0;
  transaction(db, () => {
    for (const video of videos) {
      const matches = perfumesIn(video.title, catalog);
      if (matches.length > 0 && !isKnown(video.externalId)) added++;
      for (const perfume of matches) {
        linkVideo(db, perfume.id, "canal", 0, {
          ...video, publishedAt: video.publishedAt ?? uploads.get(video.externalId)?.publishedAt ?? null, language: "es",
        });
      }
    }
  });
  return added;
}

async function scanChannel(db: DatabaseSync, source: ChannelSource, channelId: string, deep: boolean): Promise<number> {
  const catalog = catalogEntries(db);
  const isKnown = knownVideo(db);
  // En una revisión a fondo entran también los conocidos: pueden hablar de un perfume recién agregado al catálogo.
  const uploads = (await source.uploads(channelId, deep, newSignal())).filter(
    ({ externalId, title }) =>
      (deep || !isKnown(externalId)) && !isHidden(db, { platform: "youtube", externalId }) && perfumesIn(title, catalog).length > 0,
  );
  if (uploads.length === 0) return 0;
  const videos = await source.details(uploads.map((u) => u.externalId), newSignal());
  return save(db, videos, new Map(uploads.map((u) => [u.externalId, u])));
}

/** Vuelve a comprobar lo que lleva semanas guardado. Lo que ya no existe se queda sin renovar y caduca. */
async function renew(db: DatabaseSync, source: ChannelSource): Promise<void> {
  const stale = db
    .prepare(
      `SELECT v.external_id AS id FROM videos v JOIN perfume_videos pv ON pv.video_id = v.id
       WHERE pv.origin = 'canal' GROUP BY v.id HAVING MIN(pv.added_at) < ? ORDER BY MIN(pv.added_at)`,
    )
    .all(Date.now() - RENEW_AFTER)
    .map((r) => r.id as string);
  // Todos en la misma revisión: si solo se tomaran los más viejos, los que ya no existen taparían a los demás.
  for (let i = 0; i < stale.length; i += RENEW_AT_ONCE) {
    save(db, await source.details(stale.slice(i, i + RENEW_AT_ONCE), newSignal()), new Map());
  }
}

/** Revisa los canales a los que ya les toca y guarda los videos nuevos que hablan de un perfume del catálogo. */
export async function scanChannels({
  source = channelSource(), channels = CHANNELS, full = false,
}: ScanOptions = {}): Promise<ScanReport> {
  const db = getDb();
  const report: ScanReport = { checked: 0, failed: 0, added: 0 };
  const lastScan = db.prepare("SELECT tried_at, done_at FROM channel_scans WHERE channel_id = ? AND source = ?");
  const tried = db.prepare(
    `INSERT INTO channel_scans (channel_id, source, tried_at) VALUES (?, ?, ?)
     ON CONFLICT DO UPDATE SET tried_at = excluded.tried_at`,
  );
  const done = db.prepare("UPDATE channel_scans SET done_at = ? WHERE channel_id = ? AND source = ?");
  // Primero los que llevan más tiempo esperando: si se corta a la mitad, la próxima vez empieza por los que faltaron.
  const queue = channels
    .map(([channelId, name]) => ({
      channelId, name, last: lastScan.get(channelId, source.id) as { tried_at: number; done_at: number | null } | undefined,
    }))
    .sort((a, b) => (a.last?.tried_at ?? 0) - (b.last?.tried_at ?? 0));
  let failuresInARow = 0;
  for (const { channelId, name, last } of queue) {
    const now = Date.now();
    if (!full && last && (now - last.tried_at < RETRY_AFTER || now - (last.done_at ?? 0) < SCAN_EVERY)) continue;
    tried.run(channelId, source.id, now);
    try {
      report.added += await scanChannel(db, source, channelId, full || now - (last?.done_at ?? 0) > GAP);
      done.run(Date.now(), channelId, source.id);
      report.checked++;
      failuresInARow = 0;
    } catch (error) {
      report.failed++;
      console.error(`[canales] ${name}: ${error instanceof Error ? error.message : error}`);
      if (++failuresInARow === GIVE_UP_AFTER && !full) break;
    }
  }
  await renew(db, source).catch((error: unknown) => {
    console.error("[canales] no se pudo renovar:", error instanceof Error ? error.message : error);
  });
  purgeStale(db);
  return report;
}

const state = globalThis as { __perfuappScan?: NodeJS.Timeout };

/** Revisa al arrancar y luego cada hora; cada canal decide si ya le toca. */
export function followChannels(): void {
  if (state.__perfuappScan) return;
  if (channelSource() === feedChannels) {
    console.log("[canales] Sin YOUTUBE_API_KEY se usa el listado público de YouTube, que puede no responder. Ver README.md.");
  }
  const scan = async () => {
    try {
      const { added } = await scanChannels();
      if (added > 0) console.log(`[canales] ${added} videos nuevos`);
    } catch (error) {
      console.error("[canales]", error);
    }
  };
  state.__perfuappScan = setInterval(scan, HOUR).unref();
  setTimeout(scan, 5000).unref();
}
