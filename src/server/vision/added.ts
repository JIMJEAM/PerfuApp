import { existsSync } from "node:fs";
import { catalogChanged, getDb } from "../db.ts";
import { MODEL, modelPath } from "./fingerprint.ts";

/**
 * Las fotos de `data/` traen su huella hecha; la de un perfume agregado desde el panel se calcula aquí, para que la búsqueda
 * por foto también lo reconozca. Si la tienda no deja bajarla, la ficha la enseña igual y se intenta al volver a encender.
 */
export async function lookAtAdded(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  if ((env.VISION_PROVIDER && env.VISION_PROVIDER !== "local") || !existsSync(modelPath())) return;
  const db = getDb();
  const pending = db
    .prepare(
      `SELECT DISTINCT f.url FROM perfume_photos f JOIN added_perfumes a ON a.perfume_id = f.perfume_id
       WHERE f.url NOT IN (SELECT url FROM photo_vectors WHERE model = ?)`,
    )
    .all(MODEL.id) as { url: string }[];
  if (pending.length === 0) return;
  for (const { url } of pending) {
    try {
      // Se carga al usarlo: trae programas nativos y sin ellos la app tiene que seguir funcionando.
      await (await import("./prepare.ts")).fingerprintPhoto(db, url);
    } catch (error) {
      console.error(`[vision] no se pudo mirar la foto ${url}:`, error instanceof Error ? error.message : error);
    }
  }
  catalogChanged(db);
}
