import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { databasePath, openDatabase, rememberCatalog } from "../src/server/db.ts";
import { reloadFiles, startCatalog, updateCatalog } from "../src/server/startup.ts";
import { galleryReady } from "../src/server/vision/gallery.ts";
import { useTestDatabase } from "./helpers.ts";

const env = (extra: Record<string, string> = {}) => ({ NODE_ENV: "production" as const, ...extra });

describe("dónde vive la base de datos", () => {
  it("en Hostinger, fuera de la carpeta que cada despliegue estrena", () => {
    const site = "/home/u1/domains/perfu.app";
    expect(databasePath(env(), `${site}/hbuilds/versions/abc/nodejs`)).toBe(resolve(`${site}/perfuapp-datos/perfuapp.db`));
    expect(databasePath(env(), `${site}/hbuilds/versions/def/nodejs`)).toBe(resolve(`${site}/perfuapp-datos/perfuapp.db`));
  });

  it("en cualquier otro sitio, en var, salvo que se indique", () => {
    expect(databasePath(env(), "/srv/perfuapp")).toBe(resolve("/srv/perfuapp/var/perfuapp.db"));
    expect(databasePath(env({ PERFUAPP_DB: "" }), "/srv/perfuapp")).toBe(resolve("/srv/perfuapp/var/perfuapp.db"));
    expect(databasePath(env({ PERFUAPP_DB: "/datos/a.db" }), "/srv/perfuapp")).toBe(resolve("/datos/a.db"));
  });
});

describe("catálogo al arrancar", () => {
  let db: DatabaseSync;
  beforeEach(() => {
    db = useTestDatabase();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => void vi.restoreAllMocks());
  const names = () => (db.prepare("SELECT COUNT(*) AS n FROM perfumes WHERE name = 'cambiado'").get() as { n: number }).n;
  const change = () => void db.exec("UPDATE perfumes SET name = 'cambiado' WHERE id IN (SELECT id FROM perfumes LIMIT 1)");

  it("se carga una vez por compilación, y una versión vieja no pisa a la nueva", () => {
    updateCatalog(200);
    expect(galleryReady()).toBe(true);
    change();
    updateCatalog(200);
    updateCatalog(100);
    expect(names()).toBe(1);
    updateCatalog(300);
    expect(names()).toBe(0);
  });

  it("a mitad de un despliegue, el panel de la versión vieja no puede reponer su catálogo", () => {
    updateCatalog(200);
    change();
    expect(() => reloadFiles(100)).toThrow(/versión nueva/);
    expect(names()).toBe(1);
    reloadFiles(200);
    expect(names()).toBe(0);
  });

  it("en desarrollo se carga siempre", () => {
    updateCatalog(null);
    change();
    updateCatalog(null);
    expect(names()).toBe(0);
  });

  it("si falla sigue con el que tenía y lo intenta más tarde", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const update = vi.fn(() => {
        throw new Error("disco lleno");
      });
      const quit = vi.fn();
      startCatalog(update, quit);
      expect(log).toHaveBeenCalledWith(expect.any(String), "disco lleno");
      expect(quit).not.toHaveBeenCalled();
      update.mockImplementation(() => undefined as never);
      vi.advanceTimersByTime(60 * 60_000);
      expect(update).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("sin ningún catálogo se apaga para que lo enciendan otra vez", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.exec("DELETE FROM perfumes");
    const quit = vi.fn();
    startCatalog(() => {
      throw new Error("base ocupada");
    }, quit);
    expect(quit).toHaveBeenCalledOnce();
  });

  it("lo calculado del catálogo se repite cuando cambia y no con cada visita", () => {
    const compute = vi.fn(() => 1);
    const read = () => rememberCatalog("prueba", compute);
    read();
    db.exec("INSERT INTO vision_calls (day, calls) VALUES ('2026-01-01', 1)");
    read();
    expect(compute).toHaveBeenCalledTimes(1);
    updateCatalog(null);
    read();
    expect(compute).toHaveBeenCalledTimes(2);
  });
});

describe("dos versiones encendidas a la vez", () => {
  const folder = mkdtempSync(join(tmpdir(), "perfuapp-"));
  afterAll(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

  /** Otro proceso, que hace `code` después de escribir «listo» y recibir `go`. */
  function version(path: string, code: string) {
    const source = (file: string) => JSON.stringify(new URL(`../src/server/${file}`, import.meta.url).href);
    const child = spawn(process.execPath, ["--input-type=module", "-e", `
      const { getDb, openDatabase } = await import(${source("db.ts")});
      const { updateCatalog } = await import(${source("startup.ts")});
      const step = async (say) => { console.log(say); await new Promise((go) => process.stdin.once("data", go)); };
      ${code}
      console.log("terminado");
      process.exit(0);`], { env: { ...process.env, PERFUAPP_DB: path } });
    const it = { said: "", go: () => void child.stdin.write("ya"), closed: new Promise<number | null>((done) => child.once("exit", done)) };
    child.stdout.on("data", (text) => (it.said += text));
    child.stderr.on("data", (text) => (it.said += text));
    return it;
  }
  const waits = async (other: ReturnType<typeof version>) => {
    await vi.waitUntil(() => other.said.includes("listo"), 10_000);
    other.go();
    await new Promise((later) => setTimeout(later, 400));
    expect(other.said).not.toContain("terminado");
  };

  it("abrir la base espera a que la otra termine de usarla", async () => {
    const path = join(folder, "a.db");
    const db = new DatabaseSync(path, { timeout: 10_000 });
    try {
      // Escribiendo: justo cuando SQLite se niega a cambiar de modo sin esperar ni un momento.
      db.exec("CREATE TABLE x (y); BEGIN IMMEDIATE; INSERT INTO x VALUES (1)");
      const other = version(path, 'await step("listo"); openDatabase(process.env.PERFUAPP_DB);');
      await waits(other);
      db.exec("COMMIT");
      expect(await other.closed, other.said).toBe(0);
    } finally {
      db.close();
    }
  }, 20_000);

  it("la vieja no pone su catálogo si la nueva puso el suyo mientras esperaba", async () => {
    const path = join(folder, "b.db");
    const db = openDatabase(path);
    try {
      const old = version(path, 'getDb(); await step("listo"); updateCatalog(100);');
      await vi.waitUntil(() => old.said.includes("listo"), 10_000);
      db.exec("BEGIN IMMEDIATE; INSERT INTO settings (key, value) VALUES ('catalogo', '200')");
      await waits(old);
      db.exec("COMMIT");
      expect(await old.closed, old.said).toBe(0);
      expect(db.prepare("SELECT COUNT(*) AS n FROM perfumes").get()).toEqual({ n: 0 });
      expect(db.prepare("SELECT value FROM settings WHERE key = 'catalogo'").get()).toEqual({ value: "200" });
    } finally {
      db.close();
    }
  }, 20_000);
});
