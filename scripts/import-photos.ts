import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { ARAB_PERFUMES } from "../data/arab-perfumes.ts";
import { PERFUMES } from "../data/perfumes.ts";
import { normalize } from "../src/core/text.ts";
import { perfumeSlug } from "../src/server/ingest.ts";
import { loadScento } from "../src/server/scento.ts";

/**
 * Apunta en `data/photos.json` la dirección de la foto que Scento muestra de cada perfume que no tiene catálogo de marca.
 * Pide cada página una sola vez y despacio: lo que ya está apuntado no se vuelve a pedir.
 */
const FILE = "data/photos.json";
const PAUSE_MS = 1500;
const MAX_IMAGES = 2;

type Photos = Record<string, { page: string; images: string[] }>;
const photos: Photos = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, "utf8")) as Photos) : {};

async function get(url: string): Promise<Response> {
  await pause(PAUSE_MS);
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`${response.status} en ${url}`);
  return response;
}

interface Match {
  kind: string;
  name: string;
  house: string;
  page: string;
}

/** La página de un perfume que no salió de Scento, si la tiene. Solo vale si coinciden la casa y el nombre enteros. */
async function findPage(house: string, name: string): Promise<string | undefined> {
  const query = encodeURIComponent(name);
  const answer = (await (await get(`https://www.scento.com/api/perfume/v1/search?q=${query}`)).json()) as { detail: { matches: Match[] } };
  const same = (a: string, b: string) => normalize(a).replace(/ (paris|eau de parfum)$/, "") === normalize(b).replace(/ (paris|eau de parfum)$/, "");
  return answer.detail.matches.find((m) => m.kind === "perfume" && same(m.house, house) && same(m.name, name) && /\/perfumes\/./.test(m.page))?.page;
}

const wanted = new Map<string, () => Promise<string | undefined>>();
for (const p of [...PERFUMES, ...ARAB_PERFUMES]) wanted.set(perfumeSlug(p.house, p.name), () => findPage(p.house, p.name));
for (const p of loadScento()) wanted.set(perfumeSlug(p.house, p.name), async () => p.source);
// Los árabes con catálogo de marca ya traen su foto de ahí.
const branded = existsSync("data/brand-perfumes.json") ? (JSON.parse(readFileSync("data/brand-perfumes.json", "utf8")) as { house: string; name: string }[]) : [];
for (const p of branded) wanted.delete(perfumeSlug(p.house, p.name));

/** Se guarda cada tanto para no perder lo pedido si se corta. */
function save(): number {
  const lines = Object.entries(photos).sort(([a], [b]) => a.localeCompare(b)).map(([slug, photo]) => `  ${JSON.stringify(slug)}: ${JSON.stringify(photo)}`);
  writeFileSync(FILE, `{\n${lines.join(",\n")}\n}\n`);
  return lines.length;
}

const missing: string[] = [];
let added = 0;
for (const [slug, page] of wanted) {
  if (photos[slug]) continue;
  try {
    const url = await page();
    const html = url ? await (await get(url)).text() : "";
    const images = [...new Set([...html.matchAll(/<meta property="og:image" content="(https:[^"]+)"/g)].map((m) => m[1]!))].slice(0, MAX_IMAGES);
    if (!url || images.length === 0) {
      missing.push(slug);
      continue;
    }
    // Scento da primero una foto de ambiente y después el frasco sobre fondo blanco, que es el que sirve de miniatura.
    photos[slug] = { page: url, images: images.reverse() };
    if (++added % 20 === 0) save();
  } catch (error) {
    missing.push(slug);
    console.error(String(error));
    if (/^Error: (403|429)/.test(String(error))) break;
  }
}
console.log(`Fotos nuevas: ${added}. En total: ${save()}.`);
if (missing.length > 0) console.log(`Sin foto: ${missing.join(", ")}`);
