import { rmSync } from "node:fs";
import { databasePath, openDatabase } from "../src/server/db.ts";
import { seedDatabase } from "../src/server/seed.ts";
import { loadFingerprints } from "../src/server/vision/gallery.ts";

const path = databasePath();
if (process.argv.includes("--reset")) {
  for (const suffix of ["", "-wal", "-shm"]) rmSync(path + suffix, { force: true });
}
const db = openDatabase(path);
const { perfumes, dupes, videos } = seedDatabase(db);
loadFingerprints(db);
db.close();
console.log(`Catálogo listo: ${perfumes} perfumes, ${dupes} pares de dupes, ${videos} videos → ${path}`);
