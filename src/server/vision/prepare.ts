import type { DatabaseSync } from "node:sqlite";
import { photoAt } from "../../core/photo-url.ts";
import { download } from "./download.ts";
import { MODEL, toBlob } from "./fingerprint.ts";
import { catalogFingerprint } from "./look.ts";

const WIDTH = 300;
/** Las de las tiendas pesan hasta unos 5 MB sin reducir. */
const MAX_BYTES = 20 * 1024 * 1024;

/** Mira una foto del catálogo y guarda su huella. La foto no se guarda. */
export async function fingerprintPhoto(db: DatabaseSync, url: string): Promise<void> {
  const photo = await download(photoAt(url, WIDTH), MAX_BYTES).catch(() => download(url, MAX_BYTES));
  const vector = toBlob(await catalogFingerprint(photo));
  db.prepare("INSERT OR REPLACE INTO photo_vectors (model, url, vector) VALUES (?, ?, ?)").run(MODEL.id, url, vector);
}
