import { readFileSync, writeFileSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { catalogChanged, getDb, rememberCatalog, transaction } from "../db.ts";
import { BLOB_SIZE, dot, type Fingerprint, fromBlob, MODEL, unit } from "./fingerprint.ts";

/** Cuánto sube o baja el parecido por el color, y qué parecido de color ni suma ni resta. */
const COLOR_WEIGHT = 0.3;
const COLOR_NEUTRAL = 0.6;

interface Gallery {
  photos: (Fingerprint & { slug: string })[];
  mean: Float32Array;
}

const minus = (a: Float32Array, b: Float32Array) => a.map((x, i) => x - b[i]!);

/**
 * A cada forma se le resta la media de todas: lo que tienen en común (fondo blanco, un objeto alto en el centro) no
 * distingue un frasco de otro, y sin restarlo unas pocas fotos se parecen a cualquier cosa.
 */
const gallery = () =>
  rememberCatalog("huellas", (): Gallery => {
    const rows = getDb()
      .prepare(
        `SELECT p.slug, v.vector FROM photo_vectors v
         JOIN perfume_photos f ON f.url = v.url JOIN perfumes p ON p.id = f.perfume_id
         WHERE v.model = ? AND length(v.vector) = ${BLOB_SIZE}`,
      )
      .all(MODEL.id) as { slug: string; vector: Uint8Array }[];
    const photos = rows.map((r) => ({ slug: r.slug, ...fromBlob(r.vector) }));
    const mean = new Float32Array(MODEL.size);
    for (const { shape } of photos) for (let i = 0; i < mean.length; i++) mean[i]! += shape[i]! / photos.length;
    return { mean, photos: photos.map((p) => ({ ...p, shape: unit(minus(p.shape, mean)) })) };
  });

/**
 * Las huellas viajan con el código: calcularlas exige bajar miles de fotos, y las tiendas no siempre dejan que lo haga un
 * servidor.
 */
const FILE = new URL("../../../data/photo-fingerprints.json", import.meta.url);
interface Fingerprints {
  model: string;
  /** Dirección de la foto → su huella, en base64. */
  photos: Record<string, string>;
}
const readFingerprints = () => JSON.parse(readFileSync(FILE, "utf8")) as Fingerprints;

/** Pasa a la base las huellas del archivo que le falten y quita las que ya no sirven. */
export function loadFingerprints(db: DatabaseSync, { model, photos } = readFingerprints()): void {
  transaction(db, () => {
    db.prepare("DELETE FROM photo_vectors WHERE model <> ? OR url NOT IN (SELECT url FROM perfume_photos)").run(MODEL.id);
    if (model !== MODEL.id) return;
    const add = db.prepare(
      "INSERT OR IGNORE INTO photo_vectors (model, url, vector) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM perfume_photos WHERE url = ?2)",
    );
    for (const [url, vector] of Object.entries(photos)) add.run(model, url, Buffer.from(vector, "base64"));
    catalogChanged(db);
  });
}

/** Una foto por línea, para que en Git se vea qué cambió. */
export function saveFingerprints(db: DatabaseSync): void {
  const rows = db.prepare("SELECT url, vector FROM photo_vectors WHERE model = ? ORDER BY url").all(MODEL.id) as { url: string; vector: Uint8Array }[];
  const lines = rows.map((r) => `${JSON.stringify(r.url)}: "${Buffer.from(r.vector).toString("base64")}"`);
  writeFileSync(FILE, `{"model": "${MODEL.id}", "photos": {\n${lines.join(",\n")}\n}}\n`);
}

export function galleryReady(): boolean {
  return getDb().prepare("SELECT 1 FROM photo_vectors WHERE model = ? LIMIT 1").get(MODEL.id) !== undefined;
}

/** Los perfumes cuya foto más se parece, de mayor a menor (1 es casi idéntica). */
export function mostAlike(photo: { shapes: Float32Array[]; color: Float32Array }, limit: number): { slug: string; likeness: number }[] {
  const { photos, mean } = gallery();
  const views = photo.shapes.map((shape) => unit(minus(shape, mean)));
  const best = new Map<string, number>();
  for (const { slug, shape, color } of photos) {
    const likeness = Math.max(...views.map((view) => dot(view, shape))) + COLOR_WEIGHT * (dot(photo.color, color) - COLOR_NEUTRAL);
    if (likeness > (best.get(slug) ?? -1)) best.set(slug, likeness);
  }
  return [...best].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([slug, likeness]) => ({ slug, likeness }));
}
