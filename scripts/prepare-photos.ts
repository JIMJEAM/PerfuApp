import { photoAt } from "../src/core/photo-url.ts";
import { catalogChanged, databasePath, openDatabase } from "../src/server/db.ts";
import { downloadModel, MODEL, toBlob } from "../src/server/vision/fingerprint.ts";
import { loadFingerprints, saveFingerprints } from "../src/server/vision/gallery.ts";
import { catalogFingerprint } from "../src/server/vision/look.ts";

/**
 * Calcula la huella de cada foto del catálogo que todavía no la tenga y la guarda en `data/photo-fingerprints.json`. Se
 * puede cortar y repetir: continúa donde iba. Las fotos se miran y no se guardan.
 */
const DOWNLOADS = 8;
const WIDTH = 300;

async function download(url: string): Promise<Buffer> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

await downloadModel();
const db = openDatabase(databasePath());
loadFingerprints(db);
const pending = (
  db
    .prepare(
      `SELECT url FROM perfume_photos WHERE url NOT IN (SELECT url FROM photo_vectors WHERE model = ?)
       GROUP BY url ORDER BY MIN(position)`,
    )
    .all(MODEL.id) as { url: string }[]
).map((r) => r.url);
const save = db.prepare("INSERT OR REPLACE INTO photo_vectors (model, url, vector) VALUES (?, ?, ?)");
const total = pending.length;
let done = 0;
const failed: string[] = [];
console.log(total === 0 ? "Todas las fotos tienen ya su huella." : `Fotos por mirar: ${total}.`);

const queue = pending[Symbol.iterator]();
await Promise.all(
  Array.from({ length: DOWNLOADS }, async () => {
    for (const url of queue) {
      try {
        const photo = await download(photoAt(url, WIDTH)).catch(() => download(url));
        save.run(MODEL.id, url, toBlob(await catalogFingerprint(photo)));
      } catch (error) {
        failed.push(`${url}: ${error instanceof Error ? error.message : error}`);
      }
      if (++done % 250 === 0) console.log(`${done} de ${total}`);
    }
  }),
);
saveFingerprints(db);
catalogChanged(db);
db.close();
if (failed.length > 0) console.log(`No se pudieron mirar ${failed.length}; se intentará la próxima vez:\n${failed.slice(0, 10).join("\n")}`);
console.log("Búsqueda por foto lista.");
