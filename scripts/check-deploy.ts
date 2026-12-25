import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { get } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { saveAdded } from "../src/server/added.ts";
import { createSession, registerUser, SESSION_COOKIE } from "../src/server/auth.ts";
import { getDb } from "../src/server/db.ts";
import { MODEL, modelPath } from "../src/server/vision/fingerprint.ts";

/**
 * Prueba la compilación como la enciende Hostinger: el servidor independiente en una carpeta nueva, lejos del proyecto,
 * sin `npm start`. Antes hay que compilar con NEXT_OUTPUT=standalone.
 */
const PORT = 3399;
const SITE = `http://127.0.0.1:${PORT}`;
const root = mkdtempSync(join(tmpdir(), "perfuapp-"));
const data = join(root, "perfuapp-datos");
const folder = join(root, "hbuilds/versions/1/nodejs");

function check(condition: boolean, what: string): void {
  if (!condition) throw new Error(`Falla: ${what}`);
  console.log(`Bien: ${what}`);
}

async function until(ready: () => Promise<boolean> | boolean, what: string): Promise<void> {
  for (let i = 0; i < 240; i++) {
    if (await ready()) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Un minuto esperando: ${what}`);
}

/** Lo que responde a quien escribe otra dirección en el navegador. */
function visit(host: string, path: string): Promise<{ status?: number; location?: string }> {
  return new Promise((resolve, reject) => {
    get(SITE + path, { headers: { host } }, (r) => {
      r.resume();
      resolve({ status: r.statusCode, location: r.headers.location });
    }).once("error", reject);
  });
}

if (!existsSync(".next/standalone/server.js")) throw new Error("Compila antes con NEXT_OUTPUT=standalone");
cpSync(".next/standalone", folder, { recursive: true, verbatimSymlinks: true });
cpSync(".next/static", join(folder, ".next/static"), { recursive: true });
if (existsSync(modelPath())) {
  mkdirSync(join(data, "models"), { recursive: true });
  cpSync(modelPath(), join(data, "models", MODEL.file));
}

const { PERFUAPP_DB: _, VISION_PROVIDER: __, OPENROUTER_API_KEY: ___, ...env } = process.env;
const server = spawn(process.execPath, ["server.js"], {
  cwd: folder,
  env: { ...env, NODE_ENV: "production", PORT: String(PORT), HOSTNAME: "127.0.0.1", MODERATORS: "prueba" },
  stdio: "inherit",
});
const closed = new Promise((resolve) => server.once("exit", resolve));
try {
  await until(() => fetch(SITE).then((r) => r.ok, () => false), "la portada");
  check(existsSync(join(data, "perfuapp.db")), "la base queda fuera de la carpeta del despliegue");
  const search = await fetch(`${SITE}/api/search?q=oddysey`).then((r) => r.text());
  check(search.includes("armaf-odyssey"), "el buscador encuentra Odyssey con una errata");

  process.env.PERFUAPP_DB = join(data, "perfuapp.db");
  const cookie = `${SESSION_COOKIE}=${createSession((await registerUser("prueba", randomUUID()))!.id)}`;
  saveAdded({ house: "Lattafa", name: "Perfume de prueba", notes: { top: ["rosa"], heart: [], base: [] }, source: "https://example.com" });
  getDb().close();
  for (const path of ["", "/perfumes", "/perfumes/lattafa-perfume-de-prueba"]) {
    check((await fetch(`${SITE}/moderacion${path}`, { headers: { cookie } })).status === 200, `quien modera puede abrir /moderacion${path}`);
  }

  const www = await visit("www.perfuapp.example", "/perfumes?q=asad");
  check(www.status === 308 && www.location === "https://perfuapp.example/perfumes?q=asad", "www lleva a la misma página sin www");
  for (const host of ["perfuapp.example", "wwwperfuapp.example"]) {
    check((await visit(host, "/perfumes?q=asad")).status === 200, `${host} se queda donde está`);
  }

  await until(() => existsSync(join(data, "models", MODEL.file)), "el modelo de fotos");
  const label = `<svg width="600" height="400"><rect width="600" height="400" fill="#fff"/>
    <text x="300" y="170" font-family="sans-serif" font-size="70" text-anchor="middle">LATTAFA</text>
    <text x="300" y="280" font-family="sans-serif" font-size="70" text-anchor="middle">KHAMRAH</text></svg>`;
  const photo = await fetch(`${SITE}/api/vision/identify`, {
    method: "POST",
    body: new Uint8Array(await sharp(Buffer.from(label)).png().toBuffer()),
  });
  const { read } = (await photo.json()) as { read?: string };
  check(photo.ok, "la búsqueda por foto compara con el catálogo");
  if (!read?.includes("khamrah")) console.error(`En la etiqueta se leyó: ${read || "nada"}. El motivo está en el registro de arriba.`);
  check(read?.includes("khamrah") ?? false, "la búsqueda por foto lee la etiqueta");
} finally {
  server.kill();
  await closed;
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
