import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { getDb } from "../src/server/db.ts";
import { importLinks } from "../src/server/videos/import.ts";

const { values, positionals } = parseArgs({ options: { perfume: { type: "string" } }, allowPositionals: true });
const file = positionals[0];
if (!file || !existsSync(file)) {
  console.error("Uso: npm run videos:importar -- enlaces.txt [--perfume=lattafa-asad]");
  process.exit(1);
}
const { added, untitled, unrelated, unavailable, unanswered } = await importLinks(getDb(), readFileSync(file, "utf8"), values.perfume);
console.log(`Videos importados: ${added}.`);
for (const [reason, links] of [
  ["Sin perfumes del catálogo en el título", unrelated],
  ["Horizontales, privados, borrados u ocultos", unavailable],
  ["YouTube no respondió, repite la importación más tarde", unanswered],
] as const) {
  if (links.length === 0) continue;
  console.log(`${reason}: ${links.length}.`);
  for (const link of links.slice(0, 5)) console.log(`  ${link}`);
  if (links.length > 5) console.log("  …");
}
if (untitled.length > 0) {
  const pending = `${file.replace(/\.[^./\\]+$/, "")}.sin-titulo.txt`;
  writeFileSync(pending, untitled.map((url) => `${url} | \n`).join(""));
  console.log(
    `Sin título: ${untitled.length}. Están en ${pending}: escribe el título después de cada «|» e importa ese archivo, ` +
      "o repite con --perfume=… si todos son del mismo perfume.",
  );
}
