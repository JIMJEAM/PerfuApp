import type { DatabaseSync } from "node:sqlite";
import { parseVideoUrl, type VideoLink } from "./links.ts";
import { catalogEntries, perfumesIn } from "./match.ts";
import { resolveVideo } from "./oembed.ts";
import { mentionsPerfume } from "./relevance.ts";
import { linkVideo } from "./store.ts";

const PLATFORM = { youtube: "Short", tiktok: "TikTok", instagram: "Reel", facebook: "Reel" };
const AT_ONCE = 6;

export interface ImportReport {
  added: number;
  /** Enlaces de TikTok, Instagram o Facebook que llegaron sin título. */
  untitled: string[];
  /** Su título no menciona ningún perfume del catálogo. */
  unrelated: string[];
  /** Horizontales, privados, borrados o de la lista de los que no deben salir. */
  unavailable: string[];
  /** YouTube no respondió: conviene repetirlos. */
  unanswered: string[];
}

interface Entry extends VideoLink {
  title: string;
  channel: string;
}

/** Saca los videos de un texto cualquiera. Una línea puede traer «enlace | título | canal». */
export function readLinks(text: string): Entry[] {
  const found = new Map<string, Entry>();
  for (const line of text.split(/\r?\n/)) {
    const urls = [...line.matchAll(/https?:\/\/[\p{L}\p{N}._~:/?#@!$&+;=%-]+/gu)];
    const rest = urls.length === 1 ? line.slice(urls[0]!.index + urls[0]![0].length) : "";
    const [, title = "", channel = ""] = rest.split(/[|\t]/).map((part) => part.trim());
    for (const [url] of urls) {
      const link = parseVideoUrl(url.replace(/[.;:!?]+$/, ""));
      if (!link) continue;
      const key = `${link.platform}:${link.externalId}`;
      if (!found.get(key)?.title) found.set(key, { ...link, title, channel });
    }
  }
  return [...found.values()];
}

/**
 * Importa los videos de una lista de enlaces, como la que copia Link Grabber. Cada uno va a los perfumes que menciona
 * su título. `slug` dice de qué perfume son los de TikTok, Instagram y Facebook que vienen sin título; a los demás les ayuda si el
 * nombre es dudoso.
 */
export async function importLinks(db: DatabaseSync, text: string, slug?: string): Promise<ImportReport> {
  const catalog = catalogEntries(db);
  const chosen = catalog.find((p) => p.slug === slug);
  if (slug && !chosen) throw new Error(`No existe el perfume «${slug}». Usa lo que sale en la dirección de su ficha.`);
  // El título que escribió alguien al sugerir un video no sirve: importarlo lo daría por revisado.
  const stored = db.prepare(
    `SELECT title FROM videos v WHERE platform = ? AND external_id = ?
       AND EXISTS (SELECT 1 FROM perfume_videos WHERE video_id = v.id AND origin <> 'comunidad')`,
  );
  const report: ImportReport = { added: 0, untitled: [], unrelated: [], unavailable: [], unanswered: [] };

  const importOne = async (entry: Entry) => {
    // YouTube siempre dice su título; a los demás, si no lo traen, se les pone uno con el perfume indicado.
    const assumed = !entry.title && entry.platform !== "youtube" ? chosen : undefined;
    const known = stored.get(entry.platform, entry.externalId)?.title as string | undefined;
    const video = await resolveVideo(
      entry.url,
      entry.title || known || (assumed && `${PLATFORM[entry.platform]} sobre ${assumed.name} de ${assumed.house}`),
    );
    if ("error" in video) {
      if (video.error === "falta-titulo") report.untitled.push(entry.url);
      else if (video.error === "sin-respuesta") report.unanswered.push(entry.url);
      else report.unavailable.push(entry.url);
      return;
    }
    const perfumes = perfumesIn(video.title, catalog);
    if (chosen && !perfumes.includes(chosen) && (assumed || mentionsPerfume(video.title, chosen))) perfumes.push(chosen);
    if (perfumes.length === 0) {
      report.unrelated.push(`${entry.url} | ${video.title}`);
      return;
    }
    const linked = perfumes.map((perfume) =>
      linkVideo(db, perfume.id, "importado", 0, {
        ...video, channel: entry.channel || video.channel, ...(assumed && { language: "es" }),
      }));
    if (linked.includes(true)) report.added++;
    else report.unavailable.push(entry.url);
  };

  const entries = readLinks(text);
  const worker = async () => {
    for (let entry = entries.shift(); entry; entry = entries.shift()) await importOne(entry);
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return report;
}
