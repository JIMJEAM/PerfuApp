import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "../src/server/db.ts";
import { COLOR_SIZE, downloadModel, dot, type Fingerprint, MODEL, modelPath, toBlob } from "../src/server/vision/fingerprint.ts";
import { galleryReady, loadFingerprints } from "../src/server/vision/gallery.ts";
import { visionProviders } from "../src/server/vision/index.ts";
import { localVisionProvider } from "../src/server/vision/local.ts";
import { prepareVision } from "../src/server/startup.ts";
import { useTestDatabase } from "./helpers.ts";

const seen = vi.hoisted(() => ({ look: undefined as unknown, label: (): string => "" }));
vi.mock("../src/server/vision/look.ts", () => ({ photoFingerprint: async () => seen.look }));
vi.mock("../src/server/vision/label.ts", () => ({ readLabel: async () => seen.label() }));

/** Números cualquiera pero siempre los mismos. */
function print(seed: number): Fingerprint {
  const v = Float32Array.from({ length: MODEL.size }, (_, i) => Math.sin((i + 1) * seed * 1.7));
  const length = Math.sqrt(dot(v, v));
  return { shape: v.map((x) => x / length), color: Float32Array.from({ length: COLOR_SIZE }, (_, i) => (i === seed ? 1 : 0)) };
}

let folder: string;
let photos: { slug: string; url: string }[];
const save = (model: string, url: string, vector: Uint8Array) =>
  getDb().prepare("INSERT OR REPLACE INTO photo_vectors (model, url, vector) VALUES (?, ?, ?)").run(model, url, vector);

beforeEach(() => {
  useTestDatabase();
  folder = mkdtempSync(join(tmpdir(), "perfuapp-"));
  vi.stubEnv("PERFUAPP_DB", join(folder, "a.db"));
  photos = getDb()
    .prepare("SELECT p.slug, f.url FROM perfume_photos f JOIN perfumes p ON p.id = f.perfume_id WHERE f.position = 0 GROUP BY f.url LIMIT 6")
    .all() as { slug: string; url: string }[];
  photos.forEach((p, i) => save(MODEL.id, p.url, toBlob(print(i + 1))));
  const { shape, color } = print(1);
  seen.look = { shapes: [shape], color };
  seen.label = () => "";
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  rmSync(folder, { recursive: true, force: true });
});

describe("modelo local", () => {
  const image = { bytes: new Uint8Array(), mime: "image/png" as const };
  const identify = () => localVisionProvider.identify(image, AbortSignal.timeout(5_000));

  it("da las dos pistas: a qué se parece y qué dice la etiqueta", async () => {
    seen.label = () => "LATTAFA KHAMRAH";
    const guesses = await identify();
    expect(guesses[0]).toMatchObject({ slug: photos[0]!.slug });
    expect(guesses.at(-1)).toMatchObject({ text: "LATTAFA KHAMRAH" });
  });

  it("si la etiqueta no se puede leer sigue con el parecido", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    seen.label = () => {
      throw new Error("sin idiomas");
    };
    expect((await identify())[0]).toMatchObject({ slug: photos[0]!.slug });
    expect(log).toHaveBeenCalledWith(expect.any(String), "sin idiomas");
  });

  it("una huella dañada no estropea las demás", async () => {
    save(MODEL.id, photos[5]!.url, new Uint8Array(10));
    expect((await identify())[0]).toMatchObject({ slug: photos[0]!.slug });
  });

  it("se usa cuando tiene su modelo y sus huellas, salvo que se pida otra cosa", () => {
    const ids = (extra: Record<string, string> = {}) => visionProviders({ NODE_ENV: "test", ...extra }).map((p) => p.id);
    expect(ids()).toEqual([]);
    mkdirSync(join(folder, "models"));
    writeFileSync(modelPath(), "modelo");
    expect(ids()).toEqual(["local"]);
    expect(ids({ OPENROUTER_API_KEY: "k" })).toEqual(["local", "openrouter"]);
    expect(ids({ OPENROUTER_API_KEY: "k", VISION_PROVIDER: "openrouter" })).toEqual(["openrouter"]);
    getDb().exec("DELETE FROM photo_vectors");
    expect(ids()).toEqual([]);
  });
});

describe("huellas del archivo", () => {
  it("quita las que sobran y no carga las de otro modelo", () => {
    save("viejo", photos[0]!.url, new Uint8Array(4));
    save(MODEL.id, "https://ya-no-existe.com/a.jpg", toBlob(print(2)));
    loadFingerprints(getDb(), { model: "otro", photos: { [photos[0]!.url]: "AAAA" } });
    const left = getDb().prepare("SELECT model, url FROM photo_vectors ORDER BY url").all() as { model: string; url: string }[];
    expect(left.map((r) => r.url)).toEqual(photos.map((p) => p.url).sort());
    expect(new Set(left.map((r) => r.model))).toEqual(new Set([MODEL.id]));
    expect(galleryReady()).toBe(true);
  });
});

describe("descarga del modelo", () => {
  it("rechaza un archivo que no es el esperado y no deja nada a medias", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () => new Response("otra cosa"));
    await expect(downloadModel()).rejects.toThrow(/no es el esperado/);
    expect(() => rmSync(modelPath())).toThrow();
  });

  it("solo se hace si se va a usar, y si falla lo intenta más tarde", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    const get = vi.fn(async () => new Response("no", { status: 500 }));
    vi.stubGlobal("fetch", get);
    for (const VISION_PROVIDER of ["no", "openrouter", "http"]) await prepareVision({ NODE_ENV: "test", VISION_PROVIDER });
    expect(get).not.toHaveBeenCalled();
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      await prepareVision({ NODE_ENV: "test" });
      expect(get).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(11 * 60_000);
      expect(get).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
