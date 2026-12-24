import { z } from "zod";
import { parseVideoUrl, youtubeThumbnail } from "./links.ts";
import type { ShortVideo } from "./types.ts";

const schema = z.object({
  title: z.string(), author_name: z.string().optional(),
  width: z.coerce.number().optional(), height: z.coerce.number().optional(),
});

export type LinkError = "enlace-invalido" | "falta-titulo" | "no-disponible" | "horizontal" | "sin-respuesta";

/** Consulta el oEmbed público de YouTube, que no pide clave. */
export async function youtubeShort(id: string, signal: AbortSignal): Promise<ShortVideo | { error: LinkError }> {
  const url = `https://www.youtube.com/shorts/${id}`;
  try {
    const response = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, { signal });
    // Que YouTube esté saturado o caído no dice nada del video.
    if (response.status === 429 || response.status >= 500) return { error: "sin-respuesta" };
    if (!response.ok) return { error: "no-disponible" };
    const data = schema.parse(await response.json());
    if ((data.width ?? 0) >= (data.height ?? 1)) return { error: "horizontal" };
    return {
      platform: "youtube", externalId: id, url, title: data.title, channel: data.author_name ?? null,
      thumbnail: youtubeThumbnail(id), durationS: null, publishedAt: null, language: null,
    };
  } catch {
    return { error: "sin-respuesta" };
  }
}

/**
 * Convierte un enlace en un video. Nunca visita la dirección recibida: de YouTube consulta su oEmbed. TikTok,
 * Instagram y Facebook no dan título ni dicen si el video existe sin una cuenta de desarrollador, así que lo pone
 * quien trae el enlace.
 */
export async function resolveVideo(raw: string, title = ""): Promise<ShortVideo | { error: LinkError }> {
  const link = parseVideoUrl(raw);
  if (!link) return { error: "enlace-invalido" };
  if (link.platform === "youtube") return youtubeShort(link.externalId, AbortSignal.timeout(8000));
  const caption = title.replace(/\s+/g, " ").trim().slice(0, 200);
  if (!caption) return { error: "falta-titulo" };
  const author = link.platform === "tiktok" ? (/@[\w.-]+/.exec(link.url)?.[0] ?? null) : null;
  return { ...link, title: caption, channel: author, thumbnail: null, durationS: null, language: null };
}
