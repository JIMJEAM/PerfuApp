import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHANNELS } from "../data/channels.ts";
import { getPerfume } from "../src/server/catalog.ts";
import { channelSource, scanChannels } from "../src/server/videos/channels.ts";
import { feedChannels } from "../src/server/videos/feed.ts";
import { shortVideosFor } from "../src/server/videos/index.ts";
import { latestVideos, linkVideo, listVideos } from "../src/server/videos/store.ts";
import type { ChannelSource, ShortVideo, Upload } from "../src/server/videos/types.ts";
import { youtubeChannels } from "../src/server/videos/youtube.ts";
import { publishSuggestion, useTestDatabase } from "./helpers.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const channels: [string, string][] = [["UCuno", "Uno"], ["UCdos", "Dos"]];

let db: DatabaseSync;
beforeEach(() => {
  db = useTestDatabase();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const pass = (ms: number) => vi.setSystemTime(Date.now() + ms);
const upload = (externalId: string, title: string): Upload => ({ externalId, title, publishedAt: Date.now() });
const short = (externalId: string, title: string): ShortVideo => ({
  platform: "youtube", externalId, url: `https://www.youtube.com/shorts/${externalId}`, title, channel: "Canal",
  thumbnail: null, durationS: 30, publishedAt: null, language: null,
});
const nuevos = (slug: string) =>
  listVideos(db, getPerfume(slug)!.id).filter((v) => v.origin === "canal").map((v) => v.externalId);

/** Una fuente en memoria: `published` se puede cambiar entre revisiones. */
function fakeSource(published: Record<string, Upload[]>) {
  const everything = () => Object.values(published).flat();
  return {
    id: "api",
    uploads: vi.fn<ChannelSource["uploads"]>(async (id) => published[id] ?? []),
    details: vi.fn<ChannelSource["details"]>(async (ids) =>
      ids.flatMap((id) => everything().filter((u) => u.externalId === id).map((u) => short(id, u.title)))),
  };
}

describe("canales que se siguen", () => {
  it("guarda lo nuevo en los perfumes que menciona e ignora lo demás", async () => {
    const source = fakeSource({
      UCuno: [upload("asadkhamrah", "Asad vs Khamrah, ¿cuál compro?"), upload("sinperfume0", "Mi rutina de mañana")],
      UCdos: [upload("yaralattafa", "Yara de Lattafa")],
    });
    expect(await scanChannels({ source, channels })).toEqual({ checked: 2, failed: 0, added: 2 });
    expect(nuevos("lattafa-asad")).toEqual(["asadkhamrah"]);
    expect(nuevos("lattafa-khamrah")).toEqual(["asadkhamrah"]);
    expect(nuevos("lattafa-yara")).toEqual(["yaralattafa"]);
    expect(source.details).toHaveBeenCalledWith(["asadkhamrah"], expect.anything());
    // Un canal en español cuenta como español aunque el título no lo delate, y conserva la fecha de publicación.
    expect(listVideos(db, getPerfume("lattafa-yara")!.id).find((v) => v.externalId === "yaralattafa")).toMatchObject({
      language: "es", publishedAt: Date.now(),
    });
  });

  it("vuelve a mirar cada 3 horas y solo pide los detalles de lo que no conoce", async () => {
    const published = { UCuno: [upload("yaralattafa", "Yara de Lattafa")] };
    const source = fakeSource(published);
    const scan = () => scanChannels({ source, channels: [["UCuno", "Uno"]] });
    await scan();
    pass(2 * HOUR);
    expect((await scan()).checked).toBe(0);
    pass(HOUR - 5000);
    published.UCuno.unshift(upload("asadlattafa", "Reseña de Asad"));
    expect(await scan()).toEqual({ checked: 1, failed: 0, added: 1 });
    expect(source.details.mock.calls.map(([ids]) => ids)).toEqual([["yaralattafa"], ["asadlattafa"]]);
    expect(source.uploads.mock.calls.map(([, deep]) => deep)).toEqual([true, false]);
  });

  it("si un canal falla sigue con los demás y lo reintenta a la hora", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const source = fakeSource({ UCdos: [upload("yaralattafa", "Yara de Lattafa")] });
    source.uploads.mockRejectedValueOnce(new Error("503"));
    expect(await scanChannels({ source, channels })).toEqual({ checked: 1, failed: 1, added: 1 });
    pass(10 * 60_000);
    expect(await scanChannels({ source, channels })).toEqual({ checked: 0, failed: 0, added: 0 });
    pass(HOUR);
    expect(await scanChannels({ source, channels })).toEqual({ checked: 1, failed: 0, added: 0 });
  });

  it("si la fuente está caída no insiste canal por canal", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const source = fakeSource({});
    source.uploads.mockRejectedValue(new Error("503"));
    const many = Array.from({ length: 10 }, (_, i): [string, string] => [`UC${i}`, `Canal ${i}`]);
    expect((await scanChannels({ source, channels: many })).failed).toBe(3);
  });

  it("unos canales borrados no dejan sin revisar a los demás", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const source = fakeSource({});
    source.uploads.mockImplementation(async (id) => (["UC0", "UC1", "UC2"].includes(id) ? Promise.reject(new Error("404")) : []));
    const many = Array.from({ length: 10 }, (_, i): [string, string] => [`UC${i}`, `Canal ${i}`]);
    expect((await scanChannels({ source, channels: many })).checked).toBe(0);
    pass(HOUR);
    expect(await scanChannels({ source, channels: many })).toEqual({ checked: 7, failed: 3, added: 0 });
    // A mano se intentan todos, aunque los primeros fallen.
    source.uploads.mockRejectedValue(new Error("503"));
    expect((await scanChannels({ source, channels: many, full: true })).failed).toBe(10);
  });

  it("completa un video que antes llegó por una búsqueda o una sugerencia", async () => {
    const [asad, khamrah] = [getPerfume("lattafa-asad")!, getPerfume("lattafa-khamrah")!];
    publishSuggestion(db, asad.id, short("asadkhamrah", "Asad: título de la gente"));
    const source = fakeSource({ UCuno: [upload("asadkhamrah", "Asad vs Khamrah, ¿cuál compro?")] });
    const scan = () => scanChannels({ source, channels: [["UCuno", "Uno"]] });
    await scan();
    pass(3 * HOUR);
    linkVideo(db, khamrah.id, "busqueda", 0, short("asadkhamrah", "Asad vs Khamrah, ¿cuál compro?"));
    await scan();
    expect([nuevos("lattafa-asad"), nuevos("lattafa-khamrah")]).toEqual([["asadkhamrah"], ["asadkhamrah"]]);
    expect(latestVideos(db, 12).find((v) => v.externalId === "asadkhamrah")?.title).toBe("Asad vs Khamrah, ¿cuál compro?");
    expect(source.details).toHaveBeenCalledTimes(1);
  });

  it("una palabra corriente no basta para poner un video en una ficha", async () => {
    const source = fakeSource({
      UCuno: [
        upload("palabrasalv", "Todos los perfumes árabes son buenos, salvo este"), upload("envivohoy00", "EN VIVO hoy 9 PM"),
        upload("salvoalhamb", "Salvo de Maison Alhambra"), upload("nightoutpm0", "9 PM Night Out de @afnanperfumes"),
      ],
    });
    await scanChannels({ source, channels: [["UCuno", "Uno"]] });
    expect(nuevos("maison-alhambra-salvo")).toEqual(["salvoalhamb"]);
    expect(nuevos("afnan-9pm")).toEqual(["nightoutpm0"]);
  });

  it("renueva lo guardado aunque los canales no respondan", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const source = fakeSource({ UCuno: [upload("yaralattafa", "Yara de Lattafa")] });
    const scan = () => scanChannels({ source, channels: [["UCuno", "Uno"]] });
    await scan();
    source.uploads.mockRejectedValue(new Error("503"));
    pass(21 * DAY);
    await scan();
    pass(10 * DAY);
    await scan();
    expect(nuevos("lattafa-yara")).toEqual(["yaralattafa"]);
  });

  it("los que ya no existen no impiden renovar a los demás", async () => {
    const some = (prefix: string, count: number) =>
      Array.from({ length: count }, (_, i) => upload(`${prefix}${String(i).padStart(4, "0")}`, "Yara de Lattafa"));
    const published: Record<string, Upload[]> = { UCuno: some("borrado", 60), UCdos: some("sigueya", 70) };
    const source = fakeSource(published);
    await scanChannels({ source, channels });
    published.UCuno = [];
    pass(21 * DAY);
    await scanChannels({ source, channels });
    pass(10 * DAY);
    await scanChannels({ source, channels });
    const saved = db.prepare("SELECT external_id AS id FROM videos WHERE external_id LIKE 'borrado%' OR external_id LIKE 'sigueya%'").all();
    expect(saved).toHaveLength(70);
    expect(saved.every((r) => String(r.id).startsWith("sigueya"))).toBe(true);
  });

  it("tras días sin poder revisar vuelve a mirar a fondo", async () => {
    const source = fakeSource({ UCuno: [] });
    const scan = () => scanChannels({ source, channels: [["UCuno", "Uno"]] });
    await scan();
    pass(5 * DAY);
    await scan();
    pass(11 * DAY);
    await scan();
    expect(source.uploads.mock.calls.map(([, deep]) => deep)).toEqual([true, false, true]);
  });

  it("comprueba de nuevo lo guardado antes de que caduque y olvida lo que ya no existe", async () => {
    const published = { UCuno: [upload("yaralattafa", "Yara de Lattafa"), upload("yaraborrado", "Yara de Lattafa, parte 2")] };
    const source = fakeSource(published);
    const scan = () => scanChannels({ source, channels: [["UCuno", "Uno"]] });
    await scan();
    published.UCuno.pop();
    pass(21 * DAY);
    expect((await scan()).added).toBe(0);
    pass(10 * DAY);
    await shortVideosFor(getPerfume("lattafa-yara")!, []);
    expect(nuevos("lattafa-yara")).toEqual(["yaralattafa"]);
  });

  it("la lista de canales tiene ids válidos y sin repetir", () => {
    expect(CHANNELS.filter(([id]) => !/^UC[\w-]{22}$/.test(id))).toEqual([]);
    expect(new Set(CHANNELS.map(([id]) => id)).size).toBe(CHANNELS.length);
  });
});

describe("fuentes", () => {
  it("usa la API si hay clave y si no el listado público", () => {
    expect(channelSource({ NODE_ENV: "test", YOUTUBE_API_KEY: "a" }).id).toBe("api");
    expect(channelSource({ NODE_ENV: "test" }).id).toBe("feed");
  });

  it("la API recorre la lista de subidas del canal, y a fondo sigue las páginas", async () => {
    const page = (id: string, nextPageToken?: string) => json({
      nextPageToken,
      items: [{ snippet: { title: id, resourceId: { videoId: id } }, contentDetails: { videoPublishedAt: "2026-12-20T10:00:00Z" } }],
    });
    const fetchMock = vi.fn(async (url: string) => (url.includes("pageToken=2") ? page("b") : page("a", "2")));
    vi.stubGlobal("fetch", fetchMock);
    const source = youtubeChannels("clave");
    expect(await source.uploads("UCabc", false, AbortSignal.timeout(1000))).toEqual([
      { externalId: "a", title: "a", publishedAt: Date.UTC(2026, 11, 20, 10) },
    ]);
    expect(new URL(fetchMock.mock.calls[0]![0]).searchParams.get("playlistId")).toBe("UUabc");
    expect((await source.uploads("UCabc", true, AbortSignal.timeout(1000))).map((u) => u.externalId)).toEqual(["a", "b"]);
  });

  it("la API pide los detalles de 50 en 50", async () => {
    const fetchMock = vi.fn(async (_url: string) => json({ items: [] }));
    vi.stubGlobal("fetch", fetchMock);
    await youtubeChannels("clave").details(Array.from({ length: 120 }, (_, i) => `v${i}`), AbortSignal.timeout(1000));
    expect(fetchMock.mock.calls.map(([url]) => new URL(url).searchParams.get("id")!.split(",").length)).toEqual([50, 50, 20]);
  });

  it("el listado público se lee con sus entidades y sus fechas", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(`<?xml version="1.0"?><feed><title>Canal</title>
      <entry><id>yt:video:YO2Rrj56uP4</id><yt:videoId>YO2Rrj56uP4</yt:videoId><title>Asad &amp; Khamrah: &quot;¿cuál?&quot; &#39;ya&#39; &#x1F525;</title>
      <published>2026-12-20T10:00:00+00:00</published></entry>
      <entry><title>Sin id</title></entry></feed>`)));
    expect(await feedChannels.uploads("UCabc", false, AbortSignal.timeout(1000))).toEqual([
      { externalId: "YO2Rrj56uP4", title: "Asad & Khamrah: \"¿cuál?\" 'ya' 🔥", publishedAt: Date.UTC(2026, 11, 20, 10) },
    ]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    await expect(feedChannels.uploads("UCabc", false, AbortSignal.timeout(1000))).rejects.toThrow("503");
  });

  it("sin clave conserva solo los verticales que siguen publicados", async () => {
    const answers: Record<string, Response> = {
      vertical000: json({ title: "Yara", width: 113, height: 200 }), horizontal0: json({ title: "Yara", width: 200, height: 113 }),
      borrado0000: json({}, 404),
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => answers[/shorts%2F([\w-]{11})/.exec(url)![1]!]!));
    const found = await feedChannels.details(Object.keys(answers), AbortSignal.timeout(1000));
    expect(found.map((v) => v.externalId)).toEqual(["vertical000"]);
  });
});
