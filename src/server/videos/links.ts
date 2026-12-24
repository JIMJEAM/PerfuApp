import type { Platform } from "./types.ts";

const HOSTS: [host: string, platform: Platform][] = [
  ["youtube.com", "youtube"], ["youtu.be", "youtube"], ["tiktok.com", "tiktok"],
  ["instagram.com", "instagram"], ["facebook.com", "facebook"],
];

export interface VideoLink {
  platform: Platform;
  externalId: string;
  url: string;
  publishedAt: number | null;
}

const plausible = (ms: number) => (ms > Date.UTC(2010, 0) && ms <= Date.now() ? ms : null);

/** TikTok guarda la fecha de publicación en los primeros 32 bits del id. */
const tiktokDate = (id: string) => plausible(Number(BigInt(id) >> 32n) * 1000);

const BASE64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
/** El código de un reel es su id en base 64, y el id lleva la fecha a partir del bit 23. */
function instagramDate(code: string): number | null {
  let id = 0n;
  for (const char of code.slice(0, 11)) id = id * 64n + BigInt(BASE64URL.indexOf(char));
  return plausible(Number(id >> 23n) + 1_314_220_021_721);
}

/** Reconoce plataforma e id a partir de un enlace. Null si no es un video conocido. */
export function parseVideoUrl(raw: string): VideoLink | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  const known = HOSTS.find(([h]) => host === h || host.endsWith(`.${h}`));
  if (!known) return null;
  const [site, platform] = known;
  const path = url.pathname;

  if (platform === "youtube") {
    const id =
      site === "youtu.be" ? path.slice(1) : (/^\/(?:shorts|embed)\/([^/]+)/.exec(path)?.[1] ?? url.searchParams.get("v"));
    if (!id || !/^[\w-]{11}$/.test(id)) return null;
    return { platform, externalId: id, url: `https://www.youtube.com/shorts/${id}`, publishedAt: null };
  }
  if (platform === "tiktok") {
    const m = /^\/(@[\w.-]+)\/video\/([1-9]\d{4,19})/.exec(path);
    if (!m) return null;
    return { platform, externalId: m[2]!, url: `https://www.tiktok.com/${m[1]}/video/${m[2]}`, publishedAt: tiktokDate(m[2]!) };
  }
  if (platform === "instagram") {
    const id = /^\/(?!share\/)(?:[\w.]+\/)?(?:reels?|p|tv)\/([\w-]{5,60})\/?$/.exec(path)?.[1];
    return id ? { platform, externalId: id, url: `https://www.instagram.com/reel/${id}/`, publishedAt: instagramDate(id) } : null;
  }
  // El mismo video tiene varias direcciones en Facebook; se guarda una sola. Aquí y en TikTok, sin ceros delante: serían otra más.
  const id =
    /^\/reels?\/([1-9]\d*)/.exec(path)?.[1] ?? /\/videos\/(?:[^/]+\/)?([1-9]\d*)\/?$/.exec(path)?.[1] ??
    (/^\/watch\/?$/.test(path) ? /^[1-9]\d*$/.exec(url.searchParams.get("v") ?? "")?.[0] : undefined);
  return id ? { platform, externalId: id, url: `https://www.facebook.com/reel/${id}/`, publishedAt: null } : null;
}

/** La miniatura vertical de un Short. */
export const youtubeThumbnail = (id: string) => `https://i.ytimg.com/vi/${id}/oardefault.jpg`;
