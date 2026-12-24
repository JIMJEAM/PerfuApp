import { z } from "zod";
import { parseVideoUrl, youtubeThumbnail } from "./links.ts";
import type { ShortVideo, VideoProvider } from "./types.ts";

const schema = z.object({
  short_video_results: z
    .array(
      z.object({
        title: z.string(), link: z.string(), thumbnail: z.string().optional(),
        source: z.string().optional(), channel: z.string().optional(), duration: z.string().optional(),
      }),
    )
    .default([]),
});

/** «1:02» → 62 */
export function parseClock(value: string | undefined): number | null {
  if (!value || !/^\d+(:\d{1,2}){1,2}$/.test(value)) return null;
  return value.split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

/** El carrusel «Videos cortos» de Google tal cual: YouTube, TikTok, Instagram y Facebook juntos. */
export function serpapiProvider(key: string): VideoProvider {
  return {
    id: "serpapi",
    dailyLimit: 8,
    async search({ house, name }, signal) {
      const params = new URLSearchParams({
        engine: "google_short_videos", q: `${house} ${name} perfume reseña`, hl: "es", gl: "mx", api_key: key,
      });
      const response = await fetch(`https://serpapi.com/search.json?${params}`, { signal });
      if (!response.ok) throw new Error(`SerpApi respondió ${response.status}`);
      return schema.parse(await response.json()).short_video_results.flatMap((r): ShortVideo[] => {
        const link = parseVideoUrl(r.link);
        if (!link) return [];
        return [
          {
            ...link, title: r.title, channel: r.channel ?? null, durationS: parseClock(r.duration), language: null,
            thumbnail: link.platform === "youtube" ? youtubeThumbnail(link.externalId) : (r.thumbnail ?? null),
          },
        ];
      });
    },
  };
}
