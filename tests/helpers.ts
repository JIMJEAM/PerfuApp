import { openDatabase } from "../src/server/db.ts";
import { seedDatabase } from "../src/server/seed.ts";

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
