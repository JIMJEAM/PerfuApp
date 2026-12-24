import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPerfume, searchPerfumes } from "../src/server/catalog.ts";
import { configuredProviders, googleShortVideosUrl, shortVideosFor } from "../src/server/videos/index.ts";
import { parseVideoUrl } from "../src/server/videos/links.ts";
import { resolveVideo } from "../src/server/videos/oembed.ts";
import { arrange } from "../src/server/videos/order.ts";
import { languageOf } from "../src/server/videos/language.ts";
import { latestVideos, linkVideo, listVideos } from "../src/server/videos/store.ts";
import { parseClock, serpapiProvider } from "../src/server/videos/serpapi.ts";
import type { ShortVideo, VideoProvider } from "../src/server/videos/types.ts";
import { parseIsoDuration, youtubeProvider } from "../src/server/videos/youtube.ts";
import { publishSuggestion, useTestDatabase } from "./helpers.ts";

let db: DatabaseSync;
beforeEach(() => {
  db = useTestDatabase();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const video = (externalId: string, title: string, more: Partial<ShortVideo> = {}): ShortVideo => ({
  platform: "youtube", externalId, url: `https://www.youtube.com/shorts/${externalId}`, title,
  channel: "Canal", thumbnail: null, durationS: 30, publishedAt: null, language: null, ...more,
});

describe("enlaces", () => {
  it("reconoce las variantes de cada plataforma", () => {
    for (const url of [
      "https://www.youtube.com/shorts/YO2Rrj56uP4", "https://youtu.be/YO2Rrj56uP4?si=x",
      "https://m.youtube.com/watch?v=YO2Rrj56uP4&t=3",
    ]) expect(parseVideoUrl(url)).toMatchObject({ platform: "youtube", externalId: "YO2Rrj56uP4" });
    expect(parseVideoUrl("https://www.tiktok.com/@a.b/video/7511120508843347231?lang=es")).toMatchObject({
      platform: "tiktok", url: "https://www.tiktok.com/@a.b/video/7511120508843347231",
    });
    for (const url of ["https://www.instagram.com/reel/DawMzQPIVcq/", "https://instagram.com/flor.byp/p/DawMzQPIVcq/?igsh=x"]) {
      expect(parseVideoUrl(url)).toMatchObject({ platform: "instagram", url: "https://www.instagram.com/reel/DawMzQPIVcq/" });
    }
    for (const url of [
      "https://www.facebook.com/reel/1527717846086593", "https://m.facebook.com/watch/?v=1527717846086593&ref=x",
      "https://www.facebook.com/pagina/videos/un-titulo/1527717846086593/", "https://www.facebook.com/61550/videos/1527717846086593",
    ]) expect(parseVideoUrl(url)).toMatchObject({ platform: "facebook", url: "https://www.facebook.com/reel/1527717846086593/" });
  });

  it("saca la fecha del enlace en TikTok e Instagram", () => {
    const day = (url: string) => new Date(parseVideoUrl(url)!.publishedAt!).toISOString().slice(0, 10);
    expect(day("https://www.instagram.com/reel/DawMzQPIVcq/")).toBe("2026-07-14");
    expect(day("https://www.tiktok.com/@chicavainilla/video/7519704935043288325")).toBe("2025-06-25");
    // Un id inventado no da una fecha absurda.
    expect(parseVideoUrl("https://www.tiktok.com/@x/video/99999999999999999999")!.publishedAt).toBeNull();
    const tomorrow = BigInt(Math.floor(Date.now() / 1000) + 80_000) << 32n;
    expect(parseVideoUrl(`https://www.tiktok.com/@x/video/${tomorrow}`)!.publishedAt).toBeNull();
  });

  it("rechaza dominios ajenos y enlaces peligrosos", () => {
    for (const url of [
      "javascript:alert(1)", "https://youtube.com.malo.com/shorts/YO2Rrj56uP4", "http://localhost/shorts/x",
      "https://www.youtube.com/@canal", "no es un enlace", "", "https://vm.tiktok.com/ZMabc/", "https://fb.watch/abc/",
      // Con un cero delante serían el mismo video con otro id, y se saltaría la lista de los que no deben salir.
      "https://www.tiktok.com/@x/video/07511120508843347231", "https://www.facebook.com/reel/01527717846086593",
      "https://www.facebook.com/x/videos/01527717846086593/", "https://www.facebook.com/watch/?v=01527717846086593",
      "https://www.instagram.com/share/reel/BAEabcdefg/", "https://www.instagram.com/flor.byp/", "https://www.facebook.com/watch/?v=x'y",
    ]) expect(parseVideoUrl(url)).toBeNull();
  });
});

describe("proveedores", () => {
  it("lee duraciones", () => {
    expect(parseIsoDuration("PT1M5S")).toBe(65);
    expect(parseIsoDuration("PT47S")).toBe(47);
    expect(parseIsoDuration("P0D")).toBe(0);
    expect(parseClock("1:02")).toBe(62);
    expect(parseClock("en vivo")).toBeNull();
  });

  it("YouTube conserva solo verticales de hasta 3 minutos", async () => {
    const item = (id: string, duration: string, w: number, h: number) => ({
      id, snippet: { title: id, channelTitle: "c" }, contentDetails: { duration }, player: { embedWidth: String(w), embedHeight: String(h) },
    });
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url.includes("/search?")
        ? json({ items: [{ id: { videoId: "a" } }, { id: { videoId: "b" } }, { id: { videoId: "c" } }] })
        : json({ items: [item("a", "PT50S", 405, 720), item("b", "PT50S", 1280, 720), item("c", "PT3M40S", 405, 720)] })));
    const found = await youtubeProvider("clave").search({ house: "Lattafa", name: "Asad" }, AbortSignal.timeout(1000));
    expect(found.map((v) => v.externalId)).toEqual(["a"]);
  });

  it("YouTube busca en español lo del último año", async () => {
    const fetchMock = vi.fn(async (_url: string) => json({ items: [] }));
    vi.stubGlobal("fetch", fetchMock);
    await youtubeProvider("clave").search({ house: "Lattafa", name: "Asad" }, AbortSignal.timeout(1000));
    const params = new URL(fetchMock.mock.calls[0]![0]).searchParams;
    expect(params.get("relevanceLanguage")).toBe("es");
    expect(Date.now() - Date.parse(params.get("publishedAfter")!)).toBeLessThan(366 * 86_400_000);
  });

  it("SerpApi traduce el carrusel de Google y descarta sitios desconocidos", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({
      short_video_results: [
        { title: "Asad", link: "https://www.youtube.com/shorts/eo4aJdCy6Gc", duration: "0:47", channel: "Max" },
        { title: "Asad", link: "https://www.tiktok.com/@x/video/7511120508843347231", thumbnail: "https://t/x.jpg" },
        { title: "Asad", link: "https://sitio-raro.com/v/1" },
      ],
    })));
    const found = await serpapiProvider("clave").search({ house: "Lattafa", name: "Asad" }, AbortSignal.timeout(1000));
    expect(found.map((v) => [v.platform, v.durationS])).toEqual([["youtube", 47], ["tiktok", null]]);
  });

  it("se activan solo con su clave", () => {
    expect(configuredProviders({ NODE_ENV: "test" })).toEqual([]);
    expect(configuredProviders({ NODE_ENV: "test", YOUTUBE_API_KEY: "a", SERPAPI_KEY: "b" }).map((p) => p.id)).toEqual(["serpapi", "youtube"]);
  });
});

describe("búsqueda con caché", () => {
  const yara = () => getPerfume("lattafa-yara")!;
  // Yara sin los elegidos a mano, para ver solo lo que trae la búsqueda.
  beforeEach(() => void db.prepare("DELETE FROM perfume_videos WHERE perfume_id = ?").run(yara().id));
  const provider = (search: VideoProvider["search"], dailyLimit = 90): VideoProvider => ({ id: "youtube", dailyLimit, search });

  it("sin claves muestra los videos curados", async () => {
    const videos = await shortVideosFor(getPerfume("lattafa-asad")!, []);
    expect(videos.length).toBeGreaterThan(3);
    expect(videos.every((v) => v.origin === "curado" && v.language === "es")).toBe(true);
    expect(new Set(videos.slice(0, 4).map((v) => v.platform)).size).toBeGreaterThan(2);
  });

  it("busca una vez, filtra lo que no habla del perfume y reutiliza el resultado", async () => {
    const search = vi.fn(async () => [video("aaaaaaaaaaa", "Yara de Lattafa"), video("bbbbbbbbbbb", "Top 10 relojes")]);
    const first = await Promise.all([shortVideosFor(yara(), [provider(search)]), shortVideosFor(yara(), [provider(search)])]);
    const again = await shortVideosFor(yara(), [provider(search)]);
    expect(search).toHaveBeenCalledTimes(1);
    expect(first[0].map((v) => v.externalId)).toEqual(["aaaaaaaaaaa"]);
    expect(again).toEqual(first[0]);
  });

  it("si el proveedor falla sigue respondiendo y no insiste de inmediato", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const search = vi.fn(async () => Promise.reject(new Error("sin cuota")));
    await expect(shortVideosFor(yara(), [provider(search)])).resolves.toEqual([]);
    await shortVideosFor(yara(), [provider(search)]);
    expect(search).toHaveBeenCalledTimes(1);
  });

  it("respeta el límite diario", async () => {
    const search = vi.fn(async () => []);
    await shortVideosFor(yara(), [provider(search, 1)]);
    await shortVideosFor(getPerfume("lattafa-asad")!, [provider(search, 1)]);
    expect(search).toHaveBeenCalledTimes(1);
  });

  it("el tope diario aguanta visitas simultáneas a muchas fichas", async () => {
    const search = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 5));
      return [];
    });
    const all = searchPerfumes({ limit: 200 }).items;
    await Promise.all(all.map((p) => shortVideosFor(p, [provider(search, 8)])));
    expect(search).toHaveBeenCalledTimes(8);
  });

  it("una búsqueda abundante no tapa los videos curados ni los de la gente", async () => {
    const asad = getPerfume("lattafa-asad")!;
    const found = Array.from({ length: 40 }, (_, i) => video(`busqueda${String(i).padStart(3, "0")}`, "Lattafa Asad"));
    publishSuggestion(db, asad.id, video("comunidad01", "Asad"));
    db.exec("UPDATE video_suggestions SET created_at = 1");
    publishSuggestion(db, asad.id, video("comunidad02", "Asad"));
    const videos = await shortVideosFor(asad, [provider(async () => found)]);
    const from = (origin: string) => videos.filter((v) => v.origin === origin).map((v) => v.externalId);
    expect(from("busqueda")).toHaveLength(16);
    expect(from("curado").length).toBeGreaterThan(3);
    expect(from("comunidad")).toEqual(["comunidad02", "comunidad01"]);
  });

  it("renueva pasada la semana", async () => {
    const search = vi.fn(async () => []);
    await shortVideosFor(yara(), [provider(search)]);
    db.prepare("UPDATE video_fetches SET fetched_at = fetched_at - 8 * 86400000").run();
    await shortVideosFor(yara(), [provider(search)]);
    expect(search).toHaveBeenCalledTimes(2);
  });

  it("olvida a los 30 días lo que no se pudo renovar, pero no lo que sugirió la gente", async () => {
    const found = [video("aaaaaaaaaaa", "Yara de Lattafa"), video("ccccccccccc", "Yara Lattafa reseña")];
    await shortVideosFor(yara(), [provider(async () => found)]);
    publishSuggestion(db, yara().id, video("ddddddddddd", "Yara: mi opinión"));
    db.prepare("UPDATE perfume_videos SET added_at = added_at - 31 * 86400000").run();
    expect((await shortVideosFor(yara(), [])).map((v) => v.externalId)).toEqual(["ddddddddddd"]);
    expect((await shortVideosFor(getPerfume("lattafa-asad")!, [])).length).toBeGreaterThan(3);
    expect(db.prepare("SELECT 1 FROM videos WHERE external_id = 'aaaaaaaaaaa'").get()).toBeUndefined();
  });

  it("volver a sugerir un video curado no cambia su lugar", async () => {
    const asad = getPerfume("lattafa-asad")!;
    const before = await shortVideosFor(asad, []);
    publishSuggestion(db, asad.id, before[0]!);
    expect(await shortVideosFor(asad, [])).toEqual(before);
  });

  it("una sugerencia no puede cambiar el título de un video que ya estaba", () => {
    const [asad, khamrah] = [getPerfume("lattafa-asad")!, getPerfume("lattafa-khamrah")!];
    const curated = listVideos(db, asad.id).find((v) => v.platform === "tiktok")!;
    publishSuggestion(db, khamrah.id, { ...curated, title: "Khamrah: un título inventado", channel: "otro" });
    linkVideo(db, asad.id, "busqueda", 0, { ...curated, title: "Asad #fyp #viral", durationS: 40 });
    expect(listVideos(db, asad.id).find((v) => v.externalId === curated.externalId)).toEqual({ ...curated, durationS: 40 });
    expect(listVideos(db, khamrah.id).find((v) => v.externalId === curated.externalId)?.title).toBe(curated.title);
  });

  it("lo que sugiere la gente va al final de la ficha", () => {
    const asad = getPerfume("lattafa-asad")!;
    publishSuggestion(db, asad.id, video("comunidad01", "Reseña de Asad", { publishedAt: Date.now() }));
    linkVideo(db, asad.id, "busqueda", 0, video("ingles00001", "Asad review", { language: "en" }));
    expect(listVideos(db, asad.id).slice(-2).map((v) => v.externalId)).toEqual(["ingles00001", "comunidad01"]);
  });

  it("sugerir un video que ya encontró la búsqueda no lo manda al final", () => {
    linkVideo(db, yara().id, "busqueda", 0, video("yaralattafa", "Reseña de Yara", { publishedAt: Date.now() }));
    publishSuggestion(db, yara().id, video("yaralattafa", "Reseña de Yara"));
    expect(listVideos(db, yara().id)[0]).toMatchObject({ externalId: "yaralattafa", origin: "busqueda" });
  });

  it("un video en español no deja de serlo porque otra fuente diga otro idioma", () => {
    linkVideo(db, yara().id, "canal", 0, video("yaralattafa", "Yara Lattafa", { language: "es" }));
    linkVideo(db, yara().id, "busqueda", 0, video("yaralattafa", "Yara Lattafa", { language: "en" }));
    expect(listVideos(db, yara().id)[0]).toMatchObject({ origin: "canal", language: "es" });
  });

  it("guarda antes los que están en español cuando la búsqueda trae de más", async () => {
    const found = Array.from({ length: 30 }, (_, i) => video(`ingles${String(i).padStart(5, "0")}`, "The best Yara Lattafa review"));
    found.push(video("espanol0001", "Reseña de Yara de Lattafa"));
    expect((await shortVideosFor(yara(), [provider(async () => found)]))[0]!.externalId).toBe("espanol0001");
  });

  it("enlaza a la pestaña de videos cortos de Google", () => {
    expect(googleShortVideosUrl({ house: "Lattafa", name: "Yara" })).toBe(
      "https://www.google.com/search?q=Lattafa+Yara+perfume+rese%C3%B1a&udm=39&hl=es",
    );
  });
});

describe("orden", () => {
  const now = Date.UTC(2026, 11, 24);
  const at = (days: number) => now - days * 86_400_000;

  it("distingue el español", () => {
    for (const title of ["¿Vale la pena?", "Reseña de Yara", "Los 3 ASAD de Lattafa", "El mejor dupe de Aventus", "Van a dejar de producir Hawas for Him"]) {
      expect([title, languageOf(title, null), languageOf(title, "en")]).toEqual([title, "es", title.startsWith("Los") ? "en" : "es"]);
    }
    for (const title of [
      "The best Asad review", "Afnan 9PM", "Asad by Lattafa: is it worth it?", "O melhor perfume árabe", "Não compre o Asad antes de ver",
      "Lattafa Yara vs La Vie Est Belle",
      "Resenha do Club de Nuit",
    ]) expect([title, languageOf(title, null), languageOf(title, "en")]).toEqual([title, null, "en"]);
    // Estas palabras solo bastan cuando nadie dijo el idioma.
    for (const title of ["La verdad incomoda de Lattafa Khamrah", "Asad, Yara y Khamrah", "Perfume árabe Asad de Lattafa"]) {
      expect([title, languageOf(title, null), languageOf(title, "en")]).toEqual([title, "es", "en"]);
    }
    expect(languageOf("Khamrah", "es")).toBe("es");
  });

  it("primero en español, dentro de eso lo reciente, y alternando redes", () => {
    const es = (id: string, days: number | null, platform: ShortVideo["platform"] = "youtube") =>
      video(id, id, { platform, language: "es", publishedAt: days === null ? null : at(days) });
    const list = [
      video("en-hoy", "x", { language: "en", publishedAt: at(0) }),
      es("viejo", 500), es("sin-fecha", null), es("yt-1", 1), es("yt-2", 2), es("yt-3", 3), es("tk-9", 9, "tiktok"), es("ig-5", 5, "instagram"),
    ];
    expect(arrange(list, now).map((v) => v.externalId)).toEqual([
      "yt-1", "ig-5", "tk-9", "yt-2", "yt-3", "sin-fecha", "viejo", "en-hoy",
    ]);
    expect(arrange([], now)).toEqual([]);
  });

  it("la portada mezcla las cuatro redes, sin repetir ni mostrar lo que nadie revisó", () => {
    const asad = getPerfume("lattafa-asad")!;
    publishSuggestion(db, asad.id, video("comunidad01", "Reseña de Asad", { publishedAt: Date.now() }));
    const videos = latestVideos(db, 12);
    expect(videos).toHaveLength(12);
    expect(new Set(videos.map((v) => v.externalId)).size).toBe(12);
    expect(new Set(videos.slice(0, 4).map((v) => v.platform)).size).toBe(4);
    expect(videos.some((v) => v.externalId === "comunidad01")).toBe(false);
    expect(videos.every((v) => v.language === "es")).toBe(true);
  });
});

describe("videos sugeridos", () => {
  it("consulta solo el oEmbed oficial", async () => {
    const fetchMock = vi.fn(async (_url: string) => json({ title: "Yara", author_name: "Ana", width: 113, height: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await resolveVideo("https://youtu.be/YO2Rrj56uP4", "Otro título")).toMatchObject({ title: "Yara", channel: "Ana" });
    expect(fetchMock.mock.calls[0]![0]).toMatch(/^https:\/\/www\.youtube\.com\/oembed\?/);
  });

  it("explica por qué rechaza un enlace", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ title: "Yara", width: 200, height: 113 })));
    expect(await resolveVideo("https://youtu.be/YO2Rrj56uP4")).toEqual({ error: "horizontal" });
    expect(await resolveVideo("https://ejemplo.com/v")).toEqual({ error: "enlace-invalido" });
    expect(await resolveVideo("https://www.instagram.com/reel/DawMzQPIVcq/", "  ")).toEqual({ error: "falta-titulo" });
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 404)));
    expect(await resolveVideo("https://youtu.be/YO2Rrj56uP4")).toEqual({ error: "no-disponible" });
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 503)));
    expect(await resolveVideo("https://youtu.be/YO2Rrj56uP4")).toEqual({ error: "sin-respuesta" });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("sin red"))));
    expect(await resolveVideo("https://youtu.be/YO2Rrj56uP4")).toEqual({ error: "sin-respuesta" });
  });

  it("de TikTok, Instagram y Facebook toma el título que escribe la persona, sin salir a la red", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await resolveVideo("https://www.tiktok.com/@ana.p/video/7519704935043288325", " Reseña\n de Yara ")).toMatchObject({
      platform: "tiktok", title: "Reseña de Yara", channel: "@ana.p",
    });
    expect(await resolveVideo("https://www.facebook.com/reel/1527717846086593", "Yara")).toMatchObject({ platform: "facebook" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
