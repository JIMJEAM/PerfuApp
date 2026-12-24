import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPerfume } from "../src/server/catalog.ts";
import { importLinks, readLinks } from "../src/server/videos/import.ts";
import { linkVideo, listVideos } from "../src/server/videos/store.ts";
import { useTestDatabase } from "./helpers.ts";

let db: DatabaseSync;
beforeEach(() => {
  db = useTestDatabase();
});
afterEach(() => vi.unstubAllGlobals());

const TIKTOK = "https://www.tiktok.com/@ana/video/7600000000000000001";
const REEL = "https://www.instagram.com/reel/DZZZZZZZZZZ/";
const imported = (slug: string) => listVideos(db, getPerfume(slug)!.id).filter((v) => v.origin === "importado");
const titles: Record<string, string> = {
  yaralattafa: "Yara de Lattafa: reseña", relojes0000: "Top 10 relojes", asadkhamrah: "Asad o Khamrah, ¿cuál?",
};
const youtube = () =>
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const title = titles[/shorts%2F([\w-]{11})/.exec(url)![1]!];
    return title ? new Response(JSON.stringify({ title, author_name: "Ana", width: 113, height: 200 })) : new Response("", { status: 404 });
  }));

describe("leer una lista de enlaces", () => {
  it("saca los videos de cualquier texto, sin repetir", () => {
    const found = readLinks(`Link Grabber
https://www.youtube.com/shorts/yaralattafa
https://www.youtube.com/watch?v=yaralattafa&pp=x
https://www.youtube.com/@canal/shorts
<a href="https://youtu.be/asadkhamrah">x</a> https://www.youtube.com/shorts/relojes0000\r
${TIKTOK}?lang=es | Reseña de Yara | Ana P.
${REEL}\tAsad de Lattafa`);
    expect(found.map((v) => [v.externalId, v.title, v.channel])).toEqual([
      ["yaralattafa", "", ""], ["asadkhamrah", "", ""], ["relojes0000", "", ""],
      ["7600000000000000001", "Reseña de Yara", "Ana P."], ["DZZZZZZZZZZ", "Asad de Lattafa", ""],
    ]);
  });

  it("no pierde enlaces por la puntuación que llevan pegada", () => {
    const [a, b, c] = ["yaralattafa", "asadkhamrah", "relojes0000"].map((id) => `https://www.youtube.com/shorts/${id}`);
    expect(readLinks(`Mira ${a}.\n[video](${b}), ${REEL}, y (${c})!`).map((v) => v.externalId)).toEqual([
      "yaralattafa", "asadkhamrah", "DZZZZZZZZZZ", "relojes0000",
    ]);
    expect(readLinks(`${a},${b}`)).toHaveLength(2);
    expect(readLinks(`«${a}» **${b}** ${c}…`)).toHaveLength(3);
    expect(readLinks("https://www.facebook.com/x/videos/reseña-de-asad/1527717846086593/")).toHaveLength(1);
    // El título solo se lee después del enlace.
    expect(readLinks(`Reseña de Yara | ${TIKTOK}`)[0]!.title).toBe("");
  });

  it("si un enlace se repite se queda con el que trae título", () => {
    expect(readLinks(`${TIKTOK}\n${TIKTOK} | Yara`)[0]!.title).toBe("Yara");
  });
});

describe("importar", () => {
  it("pone cada video en los perfumes que menciona y dice qué dejó fuera", async () => {
    youtube();
    const report = await importLinks(db, `https://www.youtube.com/shorts/yaralattafa
https://www.youtube.com/shorts/asadkhamrah
https://www.youtube.com/shorts/relojes0000
https://www.youtube.com/shorts/borrado0000
${TIKTOK} | Reseña de Yara | Ana P.
${REEL}`);
    expect(report).toEqual({
      added: 3, untitled: [REEL], unanswered: [], unavailable: ["https://www.youtube.com/shorts/borrado0000"],
      unrelated: ["https://www.youtube.com/shorts/relojes0000 | Top 10 relojes"],
    });
    expect(imported("lattafa-yara").map((v) => [v.platform, v.channel])).toEqual(
      expect.arrayContaining([["youtube", "Ana"], ["tiktok", "Ana P."]]),
    );
    expect(imported("lattafa-asad").map((v) => v.externalId)).toEqual(["asadkhamrah"]);
    expect(imported("lattafa-khamrah").map((v) => v.externalId)).toEqual(["asadkhamrah"]);
  });

  it("con --perfume acepta los que vienen sin título, y un título posterior lo corrige", async () => {
    expect((await importLinks(db, REEL, "lattafa-yara")).added).toBe(1);
    expect(imported("lattafa-yara")[0]).toMatchObject({ title: "Reel sobre Yara de Lattafa", language: "es" });
    await importLinks(db, `${REEL} | Mi reseña de Yara`);
    expect(imported("lattafa-yara")[0]!.title).toBe("Mi reseña de Yara");
    // Volver a importarlo sin título no pierde el que ya tenía.
    await importLinks(db, REEL, "lattafa-yara");
    expect(imported("lattafa-yara").map((v) => v.title)).toEqual(["Mi reseña de Yara"]);
  });

  it("--perfume también resuelve los nombres dudosos de los que traen título", async () => {
    const line = `${TIKTOK} | Reseña 9PM: huele a chicle`;
    expect(await importLinks(db, line)).toMatchObject({ added: 0, unrelated: [`${TIKTOK} | Reseña 9PM: huele a chicle`] });
    expect((await importLinks(db, line, "afnan-9pm")).added).toBe(1);
    expect(imported("afnan-9pm")).toHaveLength(1);
    // Pero no pone en su ficha un video que habla de otro.
    await importLinks(db, `${REEL} | Reseña de Yara`, "afnan-9pm");
    expect(imported("afnan-9pm")).toHaveLength(1);
  });

  it("no da por bueno el título que escribió alguien al sugerirlo", async () => {
    linkVideo(db, getPerfume("lattafa-asad")!.id, "comunidad", 1, {
      platform: "tiktok", externalId: "7600000000000000001", url: TIKTOK, title: "Asad a mitad de precio, escríbeme",
      channel: null, thumbnail: null, durationS: null, publishedAt: null, language: null,
    });
    expect(await importLinks(db, TIKTOK)).toMatchObject({ added: 0, untitled: [TIKTOK] });
  });

  it("distingue un video borrado de una caída de YouTube", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    const url = "https://www.youtube.com/shorts/yaralattafa";
    expect(await importLinks(db, url)).toMatchObject({ added: 0, unavailable: [], unanswered: [url] });
  });

  it("avisa si el perfume no existe", async () => {
    await expect(importLinks(db, REEL, "no-existe")).rejects.toThrow("no-existe");
  });
});
