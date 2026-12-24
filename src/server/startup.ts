import { readFileSync } from "node:fs";
import { getDb } from "./db.ts";
import { seedDatabase } from "./seed.ts";
import { downloadModel } from "./vision/fingerprint.ts";
import { loadFingerprints } from "./vision/gallery.ts";

const VERSION = "catalogo";

/**
 * Pone al día el catálogo al arrancar: el alojamiento enciende el servidor directamente, sin `npm run db:seed`. En
 * producción solo hace falta una vez por compilación; así la app despierta rápido después de un rato sin visitas.
 */
export function updateCatalog(): void {
  const db = getDb();
  const build = process.env.NODE_ENV === "production" ? readFileSync(".next/BUILD_ID", "utf8") : null;
  const loaded = db.prepare("SELECT value FROM settings WHERE key = ?").get(VERSION) as { value: string } | undefined;
  if (build !== null && loaded?.value === build) return;
  const { perfumes } = seedDatabase(db);
  loadFingerprints(db);
  if (build !== null) db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").run(VERSION, build);
  console.log(`Catálogo listo: ${perfumes} perfumes.`);
}

/** Descarga el modelo de la búsqueda por foto si se va a usar y aún no está. Mientras tanto responde el respaldo, si hay clave. */
export async function prepareVision(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  if (env.VISION_PROVIDER && env.VISION_PROVIDER !== "local") return;
  await downloadModel();
}
