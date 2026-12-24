import { getDb, transaction } from "../db.ts";
import { languageOf } from "./language.ts";
import { mentionsPerfume } from "./relevance.ts";
import { serpapiProvider } from "./serpapi.ts";
import { linkVideo, listVideos, purgeStale, type StoredVideo } from "./store.ts";
import type { ShortVideo, VideoProvider } from "./types.ts";
import { youtubeProvider } from "./youtube.ts";

const DAY = 86_400_000;
const FRESH_FOR = 7 * DAY;
const RETRY_AFTER = DAY / 24;

export function configuredProviders(env: NodeJS.ProcessEnv = process.env): VideoProvider[] {
  const providers: VideoProvider[] = [];
  if (env.SERPAPI_KEY) providers.push(serpapiProvider(env.SERPAPI_KEY));
  if (env.YOUTUBE_API_KEY) providers.push(youtubeProvider(env.YOUTUBE_API_KEY));
  return providers;
}

export interface VideoTarget {
  id: number;
  house: string;
  name: string;
}

function shouldFetch(provider: VideoProvider, perfumeId: number, now: number): boolean {
  const db = getDb();
  const last = db
    .prepare("SELECT fetched_at, ok FROM video_fetches WHERE provider = ? AND perfume_id = ? ORDER BY fetched_at DESC LIMIT 1")
    .get(provider.id, perfumeId) as { fetched_at: number; ok: number } | undefined;
  if (last && now - last.fetched_at < (last.ok ? FRESH_FOR : RETRY_AFTER)) return false;
  const { used } = db
    .prepare("SELECT COUNT(*) AS used FROM video_fetches WHERE provider = ? AND fetched_at > ?")
    .get(provider.id, now - DAY) as { used: number };
  return used < provider.dailyLimit;
}

const isSpanish = (v: ShortVideo) => languageOf(v.title, v.language) === "es";

async function refresh(target: VideoTarget, provider: VideoProvider): Promise<void> {
  const db = getDb();
  // Se anota antes de llamar: así las visitas simultáneas a otras fichas ya cuentan esta búsqueda en el tope diario.
  const { lastInsertRowid } = db
    .prepare("INSERT INTO video_fetches (provider, perfume_id, fetched_at, ok) VALUES (?, ?, ?, 0)")
    .run(provider.id, target.id, Date.now());
  let results: ShortVideo[];
  try {
    results = await provider.search(target, AbortSignal.timeout(8000));
  } catch (error) {
    console.error(`[videos] ${provider.id} falló:`, error instanceof Error ? error.message : error);
    return;
  }
  transaction(db, () => {
    db.prepare("UPDATE video_fetches SET ok = 1 WHERE id = ?").run(lastInsertRowid);
    results
      .filter((v) => mentionsPerfume(v.title, target))
      // Se guardan 20: que no se queden fuera los que están en español.
      .sort((a, b) => Number(isSpanish(b)) - Number(isSpanish(a)))
      .slice(0, 20)
      .forEach((video, position) => linkVideo(db, target.id, "busqueda", position, video));
  });
}

const inFlight = new Map<number, Promise<void>>();

/** Devuelve los videos del perfume y, si hay un proveedor con clave, renueva la búsqueda cada semana. */
export async function shortVideosFor(
  target: VideoTarget, providers: VideoProvider[] = configuredProviders(),
): Promise<StoredVideo[]> {
  // Varias visitas simultáneas a la misma ficha comparten una sola búsqueda.
  let job = inFlight.get(target.id);
  if (!job) {
    // Uno por uno: comprobar y anotar ocurre sin ceder el turno, y el tope no se puede rebasar.
    const started = providers.flatMap((p) => (shouldFetch(p, target.id, Date.now()) ? [refresh(target, p)] : []));
    if (started.length > 0) {
      job = Promise.all(started).then(() => undefined);
      inFlight.set(target.id, job);
      void job.finally(() => inFlight.delete(target.id)).catch(() => undefined);
    }
  }
  await job;
  purgeStale(getDb());
  return listVideos(getDb(), target.id);
}

/** La pestaña «Videos cortos» de Google con la misma búsqueda. */
export const googleShortVideosUrl = ({ house, name }: Pick<VideoTarget, "house" | "name">) =>
  `https://www.google.com/search?${new URLSearchParams({ q: `${house} ${name} perfume reseña`, udm: "39", hl: "es" })}`;
