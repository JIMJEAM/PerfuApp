import type { DatabaseSync } from "node:sqlite";
import { openDatabase } from "../src/server/db.ts";
import { suggestVideo } from "../src/server/moderation.ts";
import { seedDatabase } from "../src/server/seed.ts";
import type { ShortVideo } from "../src/server/videos/types.ts";

/** Una sugerencia ya publicada, como la que envía quien modera. */
export function publishSuggestion(db: DatabaseSync, perfumeId: number, video: ShortVideo) {
  db.exec("INSERT OR IGNORE INTO users (id, username, password_hash, created_at) VALUES (900, 'modera', 'x', 0)");
  return suggestVideo(perfumeId, 900, video, true);
}

let seeded: Uint8Array | undefined;

/** Base en memoria con el catálogo real, instalada como la conexión del proceso. Se carga una vez por archivo y luego se copia. */
export function useTestDatabase() {
  const db = openDatabase(":memory:");
  if (seeded) db.deserialize(seeded);
  else {
    seedDatabase(db);
    seeded = db.serialize();
  }
  (globalThis as { __perfuappDb?: unknown }).__perfuappDb = db;
  return db;
}
