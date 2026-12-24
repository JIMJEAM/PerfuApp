import { z } from "zod";
import { youtubeThumbnail } from "./links.ts";
import type { ChannelSource, ShortVideo, Upload, VideoProvider } from "./types.ts";

const API = "https://www.googleapis.com/youtube/v3";
const MAX_SHORT_SECONDS = 180;
const YEAR = 365 * 86_400_000;
/** La API entrega hasta 50 por llamada, y cada llamada de estas cuesta 1 unidad de las 10 000 diarias. */
const PAGE = 50;
const DEEP_PAGES = 4;

const searchSchema = z.object({
  items: z.array(z.object({ id: z.object({ videoId: z.string().optional() }) })).default([]),
});
const videosSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string(),
        snippet: z.object({
          title: z.string(), channelTitle: z.string(), publishedAt: z.string().optional(),
          defaultAudioLanguage: z.string().optional(), defaultLanguage: z.string().optional(),
        }),
        contentDetails: z.object({ duration: z.string() }),
        player: z
          .object({ embedWidth: z.coerce.number().optional(), embedHeight: z.coerce.number().optional() })
          .optional(),
      }),
    )
    .default([]),
});
const uploadsSchema = z.object({
  nextPageToken: z.string().optional(),
  items: z
    .array(
      z.object({
        snippet: z.object({ title: z.string(), resourceId: z.object({ videoId: z.string() }) }),
        contentDetails: z.object({ videoPublishedAt: z.string().optional() }).optional(),
      }),
    )
    .default([]),
});

/** «PT1M5S» → 65 */
export function parseIsoDuration(value: string): number {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value);
  if (!m) return Number.POSITIVE_INFINITY;
  const [d, h, min, s] = m.slice(1).map((n) => Number(n ?? 0)) as [number, number, number, number];
  return d * 86400 + h * 3600 + min * 60 + s;
}

/** Fecha ISO → milisegundos, o null si no se entiende. */
export const parseDate = (value: string | undefined) => (value && Date.parse(value)) || null;

async function getJson(path: string, params: Record<string, string>, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(`${API}/${path}?${new URLSearchParams(params)}`, { signal });
  // No se incluye la URL en el error porque lleva la clave.
  if (!response.ok) throw new Error(`YouTube ${path} respondió ${response.status}`);
  return response.json();
}

/** YouTube no filtra Shorts: se conservan los verticales de hasta 3 minutos. */
async function shortsAmong(key: string, ids: string[], signal: AbortSignal): Promise<ShortVideo[]> {
  const shorts: ShortVideo[] = [];
  for (let i = 0; i < ids.length; i += PAGE) {
    const page = videosSchema.parse(
      await getJson(
        "videos",
        { key, part: "snippet,contentDetails,player", id: ids.slice(i, i + PAGE).join(","), maxHeight: "720" },
        signal,
      ),
    );
    for (const { id, snippet, contentDetails, player } of page.items) {
      const durationS = parseIsoDuration(contentDetails.duration);
      const { embedWidth, embedHeight } = player ?? {};
      const horizontal = embedWidth !== undefined && embedHeight !== undefined && embedWidth >= embedHeight;
      if (durationS > MAX_SHORT_SECONDS || horizontal) continue;
      shorts.push({
        platform: "youtube", externalId: id, url: `https://www.youtube.com/shorts/${id}`, title: snippet.title,
        channel: snippet.channelTitle, thumbnail: youtubeThumbnail(id), durationS,
        publishedAt: parseDate(snippet.publishedAt),
        language: (snippet.defaultAudioLanguage ?? snippet.defaultLanguage)?.slice(0, 2).toLowerCase() ?? null,
      });
    }
  }
  return shorts;
}

/** Busca lo del último año, en español y desde México. */
export function youtubeProvider(key: string): VideoProvider {
  return {
    id: "youtube",
    dailyLimit: 90,
    async search({ house, name }, signal) {
      const found = searchSchema.parse(
        await getJson(
          "search",
          {
            key, part: "snippet", type: "video", videoDuration: "short", videoEmbeddable: "true",
            safeSearch: "moderate", relevanceLanguage: "es", regionCode: "MX", maxResults: "50",
            publishedAfter: new Date(Date.now() - YEAR).toISOString().replace(/\.\d+Z$/, "Z"),
            q: `${house} ${name} perfume reseña`,
          },
          signal,
        ),
      );
      return shortsAmong(key, found.items.flatMap((i) => i.id.videoId ?? []), signal);
    },
  };
}

/** Lee los canales con la API oficial. Cada revisión cuesta 1 o 2 unidades por canal. */
export function youtubeChannels(key: string): ChannelSource {
  return {
    id: "api",
    async uploads(channelId, deep, signal) {
      const uploads: Upload[] = [];
      let pageToken: string | undefined;
      for (let page = 0; page < (deep ? DEEP_PAGES : 1); page++) {
        const result = uploadsSchema.parse(
          await getJson(
            "playlistItems",
            {
              // La lista «UU…» reúne todo lo que ha subido el canal «UC…».
              key, part: "snippet,contentDetails", playlistId: `UU${channelId.slice(2)}`, maxResults: String(PAGE),
              ...(pageToken && { pageToken }),
            },
            signal,
          ),
        );
        for (const { snippet, contentDetails } of result.items) {
          uploads.push({
            externalId: snippet.resourceId.videoId, title: snippet.title,
            publishedAt: parseDate(contentDetails?.videoPublishedAt),
          });
        }
        pageToken = result.nextPageToken;
        if (!pageToken) break;
      }
      return uploads;
    },
    details: (ids, signal) => shortsAmong(key, ids, signal),
  };
}
