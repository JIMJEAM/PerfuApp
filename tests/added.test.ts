import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ALSO_CALLED, NOTES } from "../data/notes.ts";
import { removePerfume, savePerfume } from "../src/app/moderacion/perfumes/actions.ts";
import { getAdded, isAdded, listAdded, listHouses, removeAdded, saveAdded } from "../src/server/added.ts";
import type { AddedPerfume } from "../src/server/added-store.ts";
import type { SessionUser } from "../src/server/auth.ts";
import { getPerfume, searchPerfumes } from "../src/server/catalog.ts";
import { getReviews, saveReview } from "../src/server/community.ts";
import { findDupes } from "../src/server/dupes.ts";
import { seedDatabase } from "../src/server/seed.ts";
import { prepareVision, startCatalog } from "../src/server/startup.ts";
import { noteNames, readTypedNotes } from "../src/server/typed-notes.ts";
import { catalogEntries, perfumesIn } from "../src/server/videos/match.ts";
import { linkVideo, listVideos } from "../src/server/videos/store.ts";
import { lookAtAdded } from "../src/server/vision/added.ts";
import { download } from "../src/server/vision/download.ts";
import { COLOR_SIZE, MODEL } from "../src/server/vision/fingerprint.ts";
import { mostAlike } from "../src/server/vision/gallery.ts";
import { useTestDatabase } from "./helpers.ts";

let visitor: SessionUser | null = null;
let later: (() => unknown)[] = [];
const look = vi.hoisted(() => ({ shape: new Float32Array(), color: new Float32Array() }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`ir a ${to}`); } }));
vi.mock("next/server", () => ({ after: (run: () => unknown) => void later.push(run) }));
vi.mock("../src/app/session.ts", () => ({ currentUser: async () => visitor }));
vi.mock("../src/server/vision/download.ts", () => ({ download: vi.fn() }));
vi.mock("../src/server/vision/look.ts", () => ({ catalogFingerprint: async () => look }));

let db: DatabaseSync;
beforeEach(() => {
  db = useTestDatabase();
  startCatalog(() => {});
  [visitor, later] = [null, []];
  vi.stubEnv("MODERATORS", "jefa");
  return () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  };
});

const PAGE = "https://tienda.example.com/asad-lunar";
const PHOTO = "https://tienda.example.com/asad-lunar.jpg";
const VIDEO = "https://www.tiktok.com/@canal/video/7000000000000000001";
const lunar: AddedPerfume = {
  house: "lattafa", name: "Asad Lunar", year: 2026, concentration: "EDP", gender: "M", source: PAGE,
  notes: { top: ["pimienta", "pina"], heart: ["cafe", "iris"], base: ["vainilla", "ambar", "benjui"] },
  photo: { url: PHOTO, page: PAGE },
};
const idOf = (slug: string) => getPerfume(slug)!.id;
const person = (username: string) =>
  db.prepare("INSERT INTO users (username, password_hash, created_at) VALUES (?, 'x', 0) RETURNING id, username").get(username) as unknown as SessionUser;
const add = (perfume: AddedPerfume, options: Parameters<typeof saveAdded>[1] = {}) => {
  const saved = saveAdded(perfume, options);
  if (!("slug" in saved)) throw new Error(JSON.stringify(saved));
  return idOf(saved.slug);
};
/** Una versión nueva trae en `data/` un perfume que antes se había agregado desde el panel. */
const alsoInData = (slug: string, written: AddedPerfume) => {
  db.prepare("INSERT INTO added_perfumes (perfume_id, data) VALUES (?, ?)").run(idOf(slug), JSON.stringify(written));
  seedDatabase(db);
};
const sources = () => db.prepare("SELECT original_id, dupe_id, source_name, source_url FROM dupe_sources WHERE source_url LIKE '%tiktok.com/@canal/%'").all().map((r) => ({ ...r }));

const video = (title: string, n: number) => ({
  platform: "tiktok" as const, externalId: String(n), url: `https://www.tiktok.com/@canal/video/${n}`, title,
  channel: "canal", thumbnail: null, durationS: null, publishedAt: null, language: "es",
});

describe("notas escritas a mano", () => {
  it("reconoce cada nota por su nombre en español y en inglés", () => {
    for (const [slug, [spanish, english]] of Object.entries(NOTES)) {
      expect(readTypedNotes(spanish)).toEqual({ notes: [slug], unknown: [] });
      expect(readTypedNotes(english)).toEqual({ notes: [slug], unknown: [] });
    }
    for (const [name, slug] of Object.entries(ALSO_CALLED)) expect(readTypedNotes(name)).toEqual({ notes: [slug], unknown: [] });
    const all = Object.keys(NOTES);
    expect(readTypedNotes(noteNames(all)).notes).toEqual(all);
  });

  it("vale pegarlas como vengan", () => {
    const read = (text: string) => readTypedNotes(text).notes;
    expect(read("Bergamota, limón y PIMIENTA ROSA")).toEqual(["bergamota", "limon", "pimienta-rosa"]);
    expect(read("Top Notes: Bergamot, Tangerine\nMadagascar Vanilla and Lemon")).toEqual(["bergamota", "mandarina", "vainilla", "limon"]);
    expect(read("Salida: rosas; almizcle blanco • rosa")).toEqual(["rosa", "almizcle"]);
    expect(read(" , \n")).toEqual([]);
    for (const text of [
      "Rosa, limón e iris", "Rosa & limón & iris", "Rosa - limón - iris", "Rosa. Limón. Iris.", "Rosa + limón + iris", "rosa con limón e iris",
      "Rose and Lemon and Iris",
    ]) expect(read(text), text).toEqual(["rosa", "limon", "iris"]);
  });

  it("no junta en una capa las notas de otra", () => {
    for (const text of ["Top Notes: Bergamot / Heart Notes: Rose / Base Notes: Oud", "Salida: bergamota\nCorazón: rosa\nFondo: oud"]) {
      expect(readTypedNotes(text)).toMatchObject({ notes: ["bergamota"], unknown: [{ closest: null }, { closest: null }] });
    }
  });

  it("nunca se come una nota sin decirlo", () => {
    expect(readTypedNotes("iris canela, rosa")).toEqual({ notes: ["rosa"], unknown: [{ text: "iris canela", closest: "Iris" }] });
    // Junte lo que junte: o se entiende todo, o se avisa.
    const all = Object.values(NOTES).map(([spanish]) => spanish);
    for (const glue of [" ", " de ", " sobre ", "_"]) {
      all.forEach((name, i) => {
        const { notes, unknown } = readTypedNotes(`${name}${glue}${all[(i + 7) % all.length]}`);
        expect(notes.length >= 2 || unknown.length > 0, `${name}${glue}${all[(i + 7) % all.length]}`).toBe(true);
      });
    }
  });

  it("de lo que no conoce propone la más parecida", () => {
    expect(readTypedNotes("vainila negra, unobtanio, cedro").unknown).toEqual([
      { text: "vainila negra", closest: "Vainilla" }, { text: "unobtanio", closest: null },
    ]);
  });
});

describe("agregar un perfume", () => {
  it("queda como los demás: ficha, buscador y parecidos", () => {
    const id = add(lunar);
    expect(getPerfume("lattafa-asad-lunar")).toMatchObject({
      id, house: "Lattafa", name: "Asad Lunar", isArab: true, year: 2026, concentration: "EDP", gender: "M", image: PHOTO, photoPage: PAGE,
      source: PAGE, notesVerified: true, country: "Emiratos Árabes Unidos",
    });
    expect(searchPerfumes({ q: "asad lunar" }).items[0]!.id).toBe(id);
    expect(findDupes(id).length).toBeGreaterThan(0);
    expect(findDupes(id).every((m) => m.consensus === null)).toBe(true);
    expect(listAdded().map((p) => p.id)).toEqual([id]);
    expect(isAdded(idOf("lattafa-asad"))).toBe(false);
  });

  it("sin notas ni foto también vale", () => {
    add({ ...lunar, notes: { top: [], heart: [], base: [] }, photo: undefined });
    expect(getPerfume("lattafa-asad-lunar")).toMatchObject({ notes: [], accords: [], image: null, notesVerified: false });
  });

  it("sigue igual al cargar otra vez el catálogo, también si una versión anterior le quitó la foto y la fuente", () => {
    const id = add(lunar, { pair: { id: idOf("dior-sauvage"), url: VIDEO } });
    const before = [getPerfume("lattafa-asad-lunar"), sources()];
    seedDatabase(db);
    expect([getPerfume("lattafa-asad-lunar"), sources()]).toEqual(before);
    db.exec("DELETE FROM perfume_photos; DELETE FROM dupe_sources;");
    seedDatabase(db);
    expect([getPerfume("lattafa-asad-lunar"), sources()]).toEqual(before);
    // Una nota que ya no exista no impide cargar el catálogo.
    db.prepare("UPDATE added_perfumes SET data = json_set(data, '$.notes.top', json('[\"nota-vieja\",\"pina\"]')) WHERE perfume_id = ?").run(id);
    seedDatabase(db);
    expect(getPerfume("lattafa-asad-lunar")!.notes.filter((n) => n.layer === "top").map((n) => n.slug)).toEqual(["pina"]);
  });

  it("avisa si ya está, o si hay otro que se llama casi igual", () => {
    const names = (name: string, options = {}) => saveAdded({ ...lunar, name }, options);
    expect(names("ASAD")).toEqual({ twin: { slug: "lattafa-asad", name: "Asad", same: true } });
    expect(names("ASAD", { different: true })).toMatchObject({ twin: { same: true } });
    expect(names("Khamrah Qahwah")).toMatchObject({ twin: { slug: "lattafa-khamrah-qahwa", same: false } });
    expect(listAdded()).toEqual([]);
    expect(names("Khamrah Qahwah", { different: true })).toEqual({ slug: "lattafa-khamrah-qahwah" });
    // Al corregirlo no vuelve a preguntar, salvo que cambie de nombre.
    expect(names("Khamrah Qahwah", { slug: "lattafa-khamrah-qahwah" })).toEqual({ slug: "lattafa-khamrah-qahwah" });
    expect(names("Khamrah Qahwaa", { slug: "lattafa-khamrah-qahwah" })).toMatchObject({ twin: { same: false } });
    expect(saveAdded({ ...lunar, house: "Afnan", name: "9 P.M." }, {})).toMatchObject({ twin: { same: true } });
  });

  it("de una casa nueva hay que decir si es árabe, y se puede corregir; de una de `data/` ya se sabe", () => {
    const nova = { ...lunar, house: "Casa nova", name: "Uno" };
    expect(saveAdded(nova, {})).toEqual({ problem: "casa" });
    add(nova, { about: { isArab: true, country: "Omán" } });
    expect(getPerfume("casa-nova-uno")).toMatchObject({ isArab: true, country: "Omán" });
    add({ ...nova, house: "Casa Nova" }, { slug: "casa-nova-uno", about: { isArab: false, country: null } });
    expect(getPerfume("casa-nova-uno")).toMatchObject({ house: "Casa Nova", isArab: false, country: null });
    seedDatabase(db);
    expect(getPerfume("casa-nova-uno")).toMatchObject({ isArab: false });
    add(lunar, { about: { isArab: false, country: "Francia" } });
    expect(getPerfume("lattafa-asad-lunar")).toMatchObject({ isArab: true, country: "Emiratos Árabes Unidos" });
    expect(listHouses().find((h) => h.name === "Casa Nova")!.settled).toBe(false);
    expect(listHouses().find((h) => h.name === "Lattafa")!.settled).toBe(true);
  });

  it("si una versión nueva trae la casa, manda lo que digan los archivos", () => {
    const houses = listHouses();
    db.exec("UPDATE houses SET name = 'DIOR', is_arab = 1, country = 'Omán' WHERE slug = 'dior'");
    seedDatabase(db);
    expect(listHouses()).toEqual(houses);
    // También si su único perfume se escribió antes en el panel.
    const { slug, name, house } = db.prepare(
      "SELECT p.slug, p.name, h.name AS house FROM perfumes p JOIN houses h ON h.id = p.house_id GROUP BY h.id HAVING COUNT(*) = 1",
    ).get() as { slug: string; name: string; house: string };
    alsoInData(slug, { ...lunar, name, house });
    expect(listHouses()).toEqual(houses);
  });

  it("aparece y desaparece al momento de lo que ya se había consultado", () => {
    const sauvage = idOf("dior-sauvage");
    const shown = () => [findDupes(sauvage), searchPerfumes({ q: "asad" }).items.map((perfume) => ({ perfume }))]
      .map((list) => list.some((m) => m.perfume.slug === "lattafa-asad-lunar"));
    expect(shown()).toEqual([false, false]);
    const id = add(lunar, { pair: { id: sauvage, url: VIDEO } });
    expect(shown()).toEqual([true, true]);
    removeAdded("lattafa-asad-lunar");
    expect(shown()).toEqual([false, false]);
    expect(findDupes(id)).toEqual([]);
  });
});

describe("la fuente de un dupe", () => {
  it("cuenta en los dos sentidos, y se cambia al corregir el perfume", () => {
    const [sauvage, asad] = [idOf("dior-sauvage"), idOf("lattafa-asad")];
    const id = add(lunar, { pair: { id: sauvage, url: VIDEO } });
    expect(sources()).toEqual([{ original_id: sauvage, dupe_id: id, source_name: "tiktok.com", source_url: VIDEO }]);
    expect(findDupes(id).find((m) => m.perfume.id === sauvage)!.citedBy).toEqual([{ name: "tiktok.com", url: VIDEO }]);
    expect(getAdded("lattafa-asad-lunar")!.pair).toMatchObject({ perfume: { id: sauvage }, url: VIDEO });
    add(lunar, { slug: "lattafa-asad-lunar" });
    expect(sources()).toEqual([]);
    const original = add({ ...lunar, house: "Dior", name: "Sauvage Lunar" }, { pair: { id: asad, url: VIDEO } });
    expect(sources()).toMatchObject([{ original_id: original, dupe_id: asad }]);
  });

  it("no compara dos del mismo lado ni con uno que no existe", () => {
    expect(saveAdded(lunar, { pair: { id: idOf("lattafa-asad"), url: VIDEO } })).toEqual({ problem: "par" });
    expect(saveAdded(lunar, { pair: { id: 999_999, url: VIDEO } })).toEqual({ problem: "par" });
    expect(listAdded()).toEqual([]);
  });

  it("no toca la cita de `data/` con la misma página", () => {
    const all = () => db.prepare("SELECT * FROM dupe_sources ORDER BY original_id, dupe_id, source_url").all();
    const before = all();
    const cited = db.prepare(
      `SELECT o.slug AS original, d.slug AS dupe, s.source_url AS url FROM dupe_sources s
       JOIN perfumes o ON o.id = s.original_id JOIN perfumes d ON d.id = s.dupe_id WHERE s.source_name LIKE '%(%'`,
    ).get() as { original: string; dupe: string; url: string };
    const { name, house } = getPerfume(cited.dupe)!;
    alsoInData(cited.dupe, { ...lunar, house, name });
    const pair = { id: idOf(cited.original), url: cited.url };
    add({ ...lunar, house, name }, { slug: cited.dupe, pair });
    expect(all()).toEqual(before);
    add({ ...lunar, house, name }, { slug: cited.dupe });
    expect(all()).toEqual(before);
  });

  it("si se borra el otro perfume, este se queda sin par y el catálogo carga", () => {
    const original = add({ ...lunar, house: "Dior", name: "Sauvage Lunar" });
    add(lunar, { pair: { id: original, url: VIDEO } });
    removeAdded("dior-sauvage-lunar");
    // Estrena el número del borrado.
    add({ ...lunar, house: "Dior", name: "Otro" });
    seedDatabase(db);
    expect(sources()).toEqual([]);
    expect(getAdded("lattafa-asad-lunar")!.pair).toBeNull();
  });

  it("si la casa cambia de lado, se rehacen los pares de todos sus perfumes", () => {
    const sauvage = idOf("dior-sauvage");
    const nova = (name: string, isArab: boolean, options = {}) =>
      add({ ...lunar, house: "Casa Nova", name }, { about: { isArab, country: null }, ...options });
    const first = nova("Primero", true, { pair: { id: sauvage, url: VIDEO } });
    nova("Otra Cosa", true);
    nova("Otra Cosa", false, { slug: "casa-nova-otra-cosa" });
    expect(sources()).toEqual([]);
    seedDatabase(db);
    expect(sources()).toEqual([]);
    nova("Otra Cosa", true, { slug: "casa-nova-otra-cosa" });
    expect(sources()).toMatchObject([{ original_id: sauvage, dupe_id: first }]);
  });
});

describe("corregir y borrar", () => {
  it("con otro nombre es la misma ficha: conserva sus reseñas", () => {
    const id = add({ ...lunar, house: "Latafa", name: "Asad Lunnar" }, { about: { isArab: true, country: null } });
    saveReview(person("ana").id, id, { scent: 8, longevity: 6, sillage: 4, value: 10 }, "");
    linkVideo(db, id, "busqueda", 0, video("Otro perfume", 4));
    db.prepare("INSERT INTO video_fetches (provider, perfume_id, fetched_at, ok) VALUES ('youtube', ?, 1, 1)").run(id);
    expect(add(lunar, { slug: "latafa-asad-lunnar" })).toBe(id);
    // Lo que se buscó con el nombre de antes no vale, y hay que volver a buscar.
    expect(listVideos(db, id)).toEqual([]);
    expect(db.prepare("SELECT 1 FROM video_fetches WHERE perfume_id = ?").get(id)).toBeUndefined();
    expect(getPerfume("latafa-asad-lunnar")).toBeNull();
    expect(getPerfume("lattafa-asad-lunar")!.house).toBe("Lattafa");
    expect(getReviews(id).count).toBe(1);
    expect(listHouses().some((h) => h.name === "Latafa")).toBe(false);
    expect(searchPerfumes({ q: "asad lunar" }).items[0]).toMatchObject({ id, name: "Asad Lunar" });
    seedDatabase(db);
    expect(listAdded().map((p) => p.slug)).toEqual(["lattafa-asad-lunar"]);
  });

  it("no toca los perfumes de `data/`", () => {
    expect(saveAdded({ ...lunar, name: "Otro" }, { slug: "lattafa-asad" })).toEqual({ problem: "borrado" });
    removeAdded("lattafa-asad");
    expect(getPerfume("lattafa-asad")).not.toBeNull();
  });

  it("un formulario abierto de antes no cae sobre otro perfume", () => {
    const id = add(lunar);
    removeAdded("lattafa-asad-lunar");
    expect(add({ ...lunar, name: "Otro" })).toBe(id);
    expect(saveAdded(lunar, { slug: "lattafa-asad-lunar" })).toEqual({ problem: "borrado" });
    expect(listAdded().map((p) => p.name)).toEqual(["Otro"]);
  });

  it("si una versión nueva lo trae en `data/` manda el panel, y al borrarlo o cambiarle el nombre queda la ficha de `data/`", () => {
    const catalog = () => [getPerfume("lattafa-asad"), db.prepare("SELECT * FROM dupe_sources ORDER BY original_id, dupe_id, source_url").all()];
    const before = catalog();
    const id = idOf("lattafa-asad");
    saveReview(person("ana").id, id, { scent: 8, longevity: 6, sillage: 4, value: 10 }, "");
    alsoInData("lattafa-asad", { ...lunar, name: "Asad", year: 1999 });
    expect(getPerfume("lattafa-asad")).toMatchObject({ id, year: 1999, image: PHOTO });
    expect(getAdded("lattafa-asad")!.inData).toBe(true);
    removeAdded("lattafa-asad");
    expect(catalog()).toEqual(before);
    expect(getReviews(id).count).toBe(1);
    expect(isAdded(id)).toBe(false);

    alsoInData("lattafa-asad", { ...lunar, name: "Asad" });
    linkVideo(db, id, "canal", 0, video("Prueba de Lattafa Asad", 6));
    linkVideo(db, id, "canal", 0, video("Prueba de Lattafa Asad Lunar", 7));
    linkVideo(db, id, "importado", 0, video("Prueba sin nombre", 8));
    // Corregirlo sin cambiarle el nombre no lo olvida.
    add({ ...lunar, name: "Asad", year: 1998 }, { slug: "lattafa-asad" });
    expect(getAdded("lattafa-asad")!.inData).toBe(true);
    add(lunar, { slug: "lattafa-asad" });
    expect(getAdded("lattafa-asad-lunar")!.inData).toBe(false);
    expect(getPerfume("lattafa-asad-lunar")!.id).toBe(id);
    expect(getPerfume("lattafa-asad")).toMatchObject({ year: 2021, name: "Asad" });
    // Cada video se queda con el perfume que nombra.
    const canal = (perfume: number) => listVideos(db, perfume).map((v) => v.title).filter((title) => title.startsWith("Prueba"));
    expect(canal(id).sort()).toEqual(["Prueba de Lattafa Asad Lunar", "Prueba sin nombre"]);
    expect(canal(idOf("lattafa-asad"))).toEqual(["Prueba de Lattafa Asad"]);
  });

  it("al borrarlo no queda nada suyo, ni para el que estrene su número", () => {
    const id = add({ ...lunar, house: "Casa Nova" }, { about: { isArab: true, country: null } });
    saveReview(person("ana").id, id, { scent: 8, longevity: 6, sillage: 4, value: 10 }, "");
    db.prepare("INSERT INTO video_fetches (provider, perfume_id, fetched_at, ok) VALUES ('youtube', ?, 1, 1)").run(id);
    linkVideo(db, id, "canal", 0, video("Solo de este", 5));
    removeAdded("casa-nova-asad-lunar");
    expect(getPerfume("casa-nova-asad-lunar")).toBeNull();
    expect(db.prepare("SELECT 1 FROM videos WHERE title = 'Solo de este'").get()).toBeUndefined();
    expect(searchPerfumes({ q: "asad lunar" }).items.some((p) => p.house === "Casa Nova")).toBe(false);
    expect(listHouses().some((h) => h.name === "Casa Nova")).toBe(false);
    expect(add(lunar)).toBe(id);
    expect(getReviews(id).count).toBe(0);
    expect(db.prepare("SELECT 1 FROM video_fetches WHERE perfume_id = ?").get(id)).toBeUndefined();
  });
});

describe("videos de un perfume agregado", () => {
  it("recibe los que ya estaban en la ficha de otro de su línea", () => {
    const asad = idOf("lattafa-asad");
    linkVideo(db, asad, "canal", 0, video("Asad Lunar de Lattafa, ¿vale la pena?", 1));
    linkVideo(db, asad, "canal", 0, video("Asad de Lattafa", 2));
    linkVideo(db, asad, "busqueda", 0, video("Asad Lunar de Lattafa, de la búsqueda", 3));
    db.exec("UPDATE perfume_videos SET added_at = 5");
    const id = add(lunar);
    expect(db.prepare("SELECT v.external_id, pv.origin, pv.added_at FROM perfume_videos pv JOIN videos v ON v.id = pv.video_id WHERE perfume_id = ?").all(id).map((r) => ({ ...r })))
      .toEqual([{ external_id: "1", origin: "canal", added_at: 5 }]);
    expect(listVideos(db, asad).length).toBeGreaterThan(1);
  });

  it("recibe los elegidos a mano, y los conserva al cargar otra vez el catálogo", () => {
    const [erba, first] = [idOf("xerjoff-erba-pura"), 1];
    const picked = listVideos(db, erba).find((v) => v.title.includes("Bharara King"))!;
    const origins = (id: number) => listVideos(db, id).filter((v) => v.externalId === picked.externalId).map((v) => v.origin);
    // También lo trajo un canal, que se olvida a los 30 días, a una ficha que sale antes.
    linkVideo(db, first, "canal", 0, picked);
    const king = { ...lunar, house: "Bharara", name: "King" };
    const about = { isArab: true, country: null };
    const id = add(king, { about });
    expect(origins(id)).toEqual(["curado"]);
    seedDatabase(db);
    expect(origins(id)).toEqual(["curado"]);
    add({ ...king, name: "Reina" }, { slug: "bharara-king", about });
    expect(origins(id)).toEqual([]);
    seedDatabase(db);
    expect(origins(id)).toEqual([]);
    expect(origins(erba)).toEqual(["curado"]);
  });

  it("si su nombre es una palabra corriente, el título tiene que decir la casa", () => {
    add({ ...lunar, name: "Domingo" });
    const slugs = (title: string) => perfumesIn(title, catalogEntries(db)).map((p) => p.slug);
    expect(slugs("Perfumes para el domingo")).not.toContain("lattafa-domingo");
    expect(slugs("Domingo de Lattafa, reseña")).toContain("lattafa-domingo");
  });
});

describe("el formulario", () => {
  const fields = {
    house: "Lattafa", name: " Asad   Lunar ", gender: "M", concentration: "EDP", year: "2026", top: "Pimienta negra, piña", heart: "Coffee", base: "vainilla",
    source: PAGE, photo: PHOTO,
  };
  const send = (changes: Record<string, string> = {}, slug: string | null = null) => {
    const data = new FormData();
    for (const [name, value] of Object.entries({ ...fields, ...changes })) data.append(name, value);
    return savePerfume(slug, {}, data).then((state) => state.error ?? "sin error", (error: Error) => error.message);
  };

  it("solo lo usa quien modera", async () => {
    const [ana, jefa] = [person("ana"), person("jefa")];
    for (visitor of [null, ana]) expect(await send()).toBe("Tu cuenta no modera.");
    expect(listAdded()).toEqual([]);
    visitor = jefa;
    expect(await send()).toBe("ir a /perfumes/lattafa-asad-lunar");
    const slug = "lattafa-asad-lunar";
    for (visitor of [null, ana]) {
      expect(await send({ name: "Otro" }, slug)).toBe("Tu cuenta no modera.");
      await expect(removePerfume(slug)).rejects.toThrow("ir a /moderacion/perfumes");
    }
    expect(getPerfume("lattafa-asad-lunar")).toMatchObject({ name: "Asad Lunar", image: PHOTO, photoPage: PAGE });
    visitor = jefa;
    await expect(removePerfume(slug)).rejects.toThrow("ir a /moderacion/perfumes");
    expect(getPerfume("lattafa-asad-lunar")).toBeNull();
  });

  it("dice qué falta o qué está mal, y no guarda nada", async () => {
    visitor = person("jefa");
    for (const [changes, error] of [
      [{ house: " " }, /Escribe la casa/], [{ name: "—" }, /Escribe el nombre/], [{ name: "a".repeat(81) }, /80 letras/],
      [{ year: "20266" }, /Revisa el año/], [{ year: "dos mil" }, /Revisa el año/],
      [{ source: "" }, /Página del perfume/], [{ source: "http://tienda.example.com/x" }, /https/], [{ photo: "javascript:alert(1)" }, /Foto/],
      [{ name: "Cœur" }, /letras comunes/], [{ house: "لطافة" }, /letras comunes/], [{ source: "https:tienda.com/x" }, /https/],
      [{ photo: `https://tienda.com/${"a".repeat(2000)}` }, /demasiado larga/], [{ photo: "https://127.0.0.1/x.jpg" }, /Foto/], [{ photo: "https://localhost/x.jpg" }, /Foto/], [{ photo: "https://[::1]/x.jpg" }, /Foto/],
      [{ top: "vainila negra, unobtanio" }, /estas notas: «vainila negra» \(¿Vainilla\?\), «unobtanio»/], [{ base: "unobtanio" }, /la nota «unobtanio»/],
      [{ house: "Casa Nova" }, /Di si la casa es árabe/], [{ name: "Asad" }, /«Asad» ya está/], [{ name: "Khamrah Qahwah" }, /casi igual que «Khamrah Qahwa»/],
      [{ pairId: String(idOf("dior-sauvage")) }, /Pega el enlace/], [{ pairUrl: VIDEO }, /Elige el perfume/],
      [{ pairId: String(idOf("lattafa-asad")), pairUrl: VIDEO }, /Solo se compara/],
    ] as [Record<string, string>, RegExp][]) {
      expect(await send(changes), JSON.stringify(changes)).toMatch(error);
    }
    expect(listAdded()).toEqual([]);
    expect(await send({ house: "Casa Nova", origin: "otros", pairId: String(idOf("lattafa-asad")), pairUrl: VIDEO, year: "", photo: "" })).toMatch(/^ir a/);
    expect(await send({ name: "Khamrah Qahwah", different: "on" })).toMatch(/^ir a/);
    expect(await send({}, "lattafa-no-esta")).toMatch(/ya no está/);
  });

  it("la búsqueda por foto lo reconoce, aunque la primera vez no se pueda bajar la foto", async () => {
    const folder = mkdtempSync(join(tmpdir(), "perfuapp-"));
    mkdirSync(join(folder, "models"));
    writeFileSync(join(folder, "models", MODEL.file), "");
    vi.stubEnv("PERFUAPP_DB", join(folder, "x.db"));
    look.shape = new Float32Array(MODEL.size).fill(0).map((_, i) => (i % 7 === 0 ? 1 : -0.2));
    look.color = new Float32Array(COLOR_SIZE).fill(0).map((_, i) => Number(i === 3));
    const asked = vi.mocked(download).mockRejectedValue(new Error("403"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      visitor = person("jefa");
      await send();
      const best = () => mostAlike({ shapes: [look.shape], color: look.color }, 1)[0]?.slug;
      expect(asked).not.toHaveBeenCalled();
      for (const run of later) await run();
      expect(log).toHaveBeenCalledOnce();
      expect(best()).not.toBe("lattafa-asad-lunar");
      asked.mockResolvedValue(Buffer.from("foto"));
      // Al encender.
      await prepareVision();
      expect(best()).toBe("lattafa-asad-lunar");
      asked.mockClear();
      await lookAtAdded();
      await lookAtAdded({ ...process.env, VISION_PROVIDER: "openrouter" });
      expect(asked).not.toHaveBeenCalled();
    } finally {
      rmSync(folder, { recursive: true });
    }
  });
});
