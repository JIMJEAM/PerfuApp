import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isModerator, registerUser } from "../src/server/auth.ts";
import { getPerfume } from "../src/server/catalog.ts";
import { getReviews, ownReview, saveReview } from "../src/server/community.ts";
import { openDatabase } from "../src/server/db.ts";
import { countWaiting, decideReview, decideVideo, listReviews, listSuggestions, suggestVideo } from "../src/server/moderation.ts";
import { seedDatabase } from "../src/server/seed.ts";
import { checkModerators } from "../src/server/startup.ts";
import { latestVideos, linkVideo, listVideos } from "../src/server/videos/store.ts";
import type { ShortVideo } from "../src/server/videos/types.ts";
import { useTestDatabase } from "./helpers.ts";

let db: DatabaseSync;
let clock = 1_000_000;
beforeEach(() => {
  db = useTestDatabase();
  // Cada cambio tiene su propia fecha, como cuando los hace una persona.
  vi.spyOn(Date, "now").mockImplementation(() => (clock += 1000));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const person = (name: string) =>
  (db.prepare("INSERT INTO users (username, password_hash, created_at) VALUES (?, 'x', 0) RETURNING id").get(name) as { id: number }).id;
const asad = () => getPerfume("lattafa-asad")!.id;
const video = (title: string, id = "7000000000000000001"): ShortVideo => ({
  platform: "tiktok", externalId: id, url: `https://www.tiktok.com/@canal/video/${id}`, title,
  channel: null, thumbnail: null, durationS: null, publishedAt: null, language: null,
});
const ratings = { scent: 8, longevity: 6, sillage: 4, value: 10 };

describe("reseñas", () => {
  const texts = () => getReviews(asad()).reviews.map((r) => r.body);
  const waiting = () => listReviews("waiting", 50);

  it("con texto no se ve ni cuenta hasta que se publica; sin texto cuenta sola", () => {
    const ana = person("ana");
    expect(saveReview(ana, asad(), ratings, "Dura todo el día")).toBe("espera");
    expect(getReviews(asad())).toEqual({ reviews: [], average: null, count: 0 });
    expect(ownReview(ana, asad())).toMatchObject({ body: "Dura todo el día", state: "espera" });
    saveReview(person("luis"), asad(), { ...ratings, scent: 2 }, "");
    expect(getReviews(asad())).toMatchObject({ count: 1, average: { scent: 2 } });

    const [item, ...others] = waiting();
    expect(others).toEqual([]);
    expect(item).toMatchObject({ username: "ana", slug: "lattafa-asad", house: "Lattafa", body: "Dura todo el día", state: "espera", scent: 8 });
    expect(decideReview(item!, "publicada")).toBe("hecho");
    expect(texts()).toEqual(["Dura todo el día"]);
    expect(getReviews(asad())).toMatchObject({ count: 2, average: { scent: 5 } });
    expect(waiting()).toEqual([]);
  });

  it("rechazada no se ve ni cuenta, y se puede cambiar de opinión", () => {
    saveReview(person("ana"), asad(), ratings, "Compra en mi tienda");
    decideReview(waiting()[0]!, "rechazada");
    expect(getReviews(asad()).count).toBe(0);
    const [decided] = listReviews("decided", 50);
    expect(decided).toMatchObject({ body: "Compra en mi tienda", state: "rechazada" });
    decideReview(decided!, "publicada");
    expect(texts()).toEqual(["Compra en mi tienda"]);
  });

  it("cambiar el texto la devuelve a la espera; cambiar solo la puntuación, no", () => {
    const ana = person("ana");
    saveReview(ana, asad(), ratings, "Muy buena");
    decideReview(waiting()[0]!, "publicada");
    expect(saveReview(ana, asad(), { ...ratings, scent: 3 }, "Muy buena")).toBe("publicada");
    expect(getReviews(asad()).average!.scent).toBe(3);
    expect(saveReview(ana, asad(), ratings, "Compra en mi tienda")).toBe("espera");
    expect(texts()).toEqual([]);
    decideReview(waiting()[0]!, "rechazada");
    // Enviar lo mismo otra vez no la salva; quitarlo y volver a ponerlo la deja en espera, no publicada.
    expect(saveReview(ana, asad(), ratings, "Compra en mi tienda")).toBe("rechazada");
    saveReview(ana, asad(), ratings, "");
    expect(getReviews(asad())).toMatchObject({ reviews: [], count: 1 });
    expect(saveReview(ana, asad(), ratings, "Compra en mi tienda")).toBe("espera");
  });

  it("no publica un texto que cambió mientras se leía, pero enviar el mismo no estorba", () => {
    const ana = person("ana");
    saveReview(ana, asad(), ratings, "Muy buena");
    const [read] = waiting();
    saveReview(ana, asad(), ratings, "Compra en mi tienda");
    expect(decideReview(read!, "publicada")).toBe("cambiada");
    expect(texts()).toEqual([]);
    expect(ownReview(ana, asad())!.state).toBe("espera");
    const [again] = waiting();
    saveReview(ana, asad(), { ...ratings, scent: 1 }, "Compra en mi tienda");
    expect(decideReview(again!, "rechazada")).toBe("hecho");
  });

  it("la publicada que se cambia desde una versión sin moderación vuelve a la espera", () => {
    const ana = person("ana");
    saveReview(ana, asad(), ratings, "Muy buena");
    decideReview(waiting()[0]!, "publicada");
    const old = db.prepare(
      `INSERT INTO reviews (user_id, perfume_id, scent, longevity, sillage, value, body, created_at) VALUES (?, ?, 1, 1, 1, 1, ?, ?)
       ON CONFLICT DO UPDATE SET scent = excluded.scent, body = excluded.body, created_at = excluded.created_at`,
    );
    old.run(ana, asad(), "Muy buena", Date.now());
    expect(texts()).toEqual(["Muy buena"]);
    old.run(ana, asad(), "Compra en mi tienda", Date.now());
    expect(texts()).toEqual([]);
    expect(waiting().map((r) => r.body)).toEqual(["Compra en mi tienda"]);
  });

  it("si dos personas moderan a la vez, la segunda se entera de lo que hizo la primera", () => {
    saveReview(person("ana"), asad(), ratings, "Compra en mi tienda");
    const [read] = waiting();
    expect(decideReview(read!, "rechazada")).toBe("hecho");
    expect(decideReview(read!, "publicada")).toBe("cambiada");
    expect(texts()).toEqual([]);
  });

  it("la de quien modera se publica al guardarla, y se puede quitar", () => {
    const jefa = person("jefa");
    expect(saveReview(jefa, asad(), ratings, "La mía", true)).toBe("publicada");
    expect(saveReview(jefa, asad(), ratings, "La mía, corregida", true)).toBe("publicada");
    expect(texts()).toEqual(["La mía, corregida"]);
    decideReview(listReviews("decided", 50)[0]!, "rechazada");
    expect(texts()).toEqual([]);
  });
});

describe("videos", () => {
  const suggested = (perfumeId = asad()) => listVideos(db, perfumeId).filter((v) => v.origin === "comunidad").map((v) => v.title);
  const waiting = () => listSuggestions("waiting", 50);
  const khamrah = () => getPerfume("lattafa-khamrah")!.id;

  it("no está en la ficha hasta que se publica, y se puede quitar", () => {
    expect(suggestVideo(asad(), person("ana"), video("Asad de Lattafa"))).toBe("espera");
    expect(suggested()).toEqual([]);
    const [item, ...others] = waiting();
    expect(others).toEqual([]);
    expect(item).toMatchObject({ username: "ana", perfume: "Asad", video: { title: "Asad de Lattafa" }, state: "espera", linked: false });
    expect(decideVideo(item!, "publicada")).toBe("hecho");
    expect(suggested()).toEqual(["Asad de Lattafa"]);
    // Nadie cambia el título de uno publicado, tampoco quien lo propuso.
    for (const name of ["luis", "eva"]) expect(suggestVideo(asad(), person(name), video("Asad: otro título"))).toBe("publicada");
    db.exec("UPDATE video_suggestions SET user_id = (SELECT id FROM users WHERE username = 'eva')");
    suggestVideo(asad(), (db.prepare("SELECT id FROM users WHERE username = 'eva'").get() as { id: number }).id, video("Asad, insulto"));
    expect(suggested()).toEqual(["Asad de Lattafa"]);

    expect(decideVideo(listSuggestions("decided", 50)[0]!, "rechazada")).toBe("hecho");
    expect(suggested()).toEqual([]);
    expect(listSuggestions("decided", 50)).toMatchObject([{ state: "rechazada" }]);
  });

  it("el rechazado no vuelve igual, pero sí con otro título", () => {
    const ana = person("ana");
    suggestVideo(asad(), ana, video("Asad, insulto"));
    decideVideo(waiting()[0]!, "rechazada");
    expect(suggestVideo(asad(), ana, video("Asad, insulto"))).toBe("rechazada");
    expect(waiting()).toEqual([]);
    expect(suggestVideo(asad(), person("luis"), video("Reseña de Asad"))).toBe("espera");
    expect(waiting()).toMatchObject([{ username: "luis", video: { title: "Reseña de Asad" } }]);
  });

  it("solo quien lo propuso corrige su título, y no mientras se publica el anterior", () => {
    const ana = person("ana");
    suggestVideo(asad(), ana, video("Asad de Lattafa"));
    const [read] = waiting();
    suggestVideo(asad(), person("luis"), video("Asad, insulto"));
    expect(waiting()).toEqual([read]);
    suggestVideo(asad(), ana, video("Asad, insulto"));
    expect(decideVideo(read!, "publicada")).toBe("cambiada");
    expect(suggested()).toEqual([]);
  });

  it("si dos personas moderan a la vez, la segunda se entera de lo que hizo la primera", () => {
    suggestVideo(asad(), person("ana"), video("Asad, insulto"));
    const [read] = waiting();
    decideVideo(read!, "rechazada");
    expect(decideVideo(read!, "publicada")).toBe("cambiada");
    expect(suggested()).toEqual([]);
  });

  it("cada ficha muestra el título que se leyó para ella", () => {
    suggestVideo(asad(), person("ana"), video("Reseña de Asad"));
    suggestVideo(khamrah(), person("luis"), video("Khamrah: compra en mi tienda"));
    const [first, second] = waiting();
    decideVideo(second!, "publicada");
    decideVideo(first!, "publicada");
    expect([suggested(), suggested(khamrah())]).toEqual([["Reseña de Asad"], ["Khamrah: compra en mi tienda"]]);
    decideVideo(listSuggestions("decided", 50).find((v) => v.slug === "lattafa-khamrah")!, "rechazada");
    expect([suggested(), suggested(khamrah())]).toEqual([["Reseña de Asad"], []]);
  });

  it("el que ya estaba en la ficha no se pone a la espera", () => {
    linkVideo(db, asad(), "canal", 0, video("Asad, del canal"));
    expect(suggestVideo(asad(), person("ana"), video("Asad de Lattafa"))).toBe("publicada");
    expect(waiting()).toEqual([]);
  });

  it("uno publicado no se pierde si la búsqueda también lo encuentra, pero fuera de su cupo", () => {
    suggestVideo(asad(), person("jefa"), video("Asad de Lattafa"), true);
    for (let i = 0; i < 20; i++) linkVideo(db, asad(), "busqueda", i, i === 18 ? video("Asad") : video("Asad", String(i)));
    const found = listVideos(db, asad()).filter((v) => ["busqueda", "comunidad"].includes(v.origin));
    expect(found).toHaveLength(17);
    expect(found.filter((v) => v.externalId === video("").externalId)).toMatchObject([{ title: "Asad de Lattafa", origin: "comunidad" }]);
  });

  it("la ficha muestra las 16 más nuevas, sin contar las que ya trajo otra fuente", () => {
    const jefa = person("jefa");
    for (let i = 0; i < 20; i++) suggestVideo(asad(), jefa, video(`Asad ${i}`, String(i)), true);
    expect(suggested()).toHaveLength(16);
    expect(suggested()).not.toContain("Asad 3");
    for (let i = 10; i < 20; i++) linkVideo(db, asad(), "importado", 0, video(`Asad ${i}`, String(i)));
    expect(suggested().sort()).toEqual(Array.from({ length: 10 }, (_, i) => `Asad ${i}`));
  });

  it("si ya se conoce por otra ficha, vale ese título", () => {
    linkVideo(db, khamrah(), "importado", 0, video("Asad y Khamrah"));
    suggestVideo(asad(), person("ana"), video("Asad, insulto"));
    expect(waiting()[0]!.video.title).toBe("Asad y Khamrah");
  });

  it("el que además trajo un canal no sale dos veces, y sigue publicado cuando el canal lo olvida", () => {
    suggestVideo(asad(), person("ana"), video("Asad de Lattafa"));
    decideVideo(waiting()[0]!, "publicada");
    linkVideo(db, asad(), "canal", 0, video("Asad, del canal"));
    const mine = () => listVideos(db, asad()).filter((v) => v.externalId === video("").externalId).map((v) => v.title);
    expect(mine()).toEqual(["Asad, del canal"]);
    expect(suggestVideo(asad(), person("luis"), video("Asad, insulto"))).toBe("publicada");
    db.exec("DELETE FROM perfume_videos WHERE origin = 'canal'");
    expect(mine()).toEqual(["Asad de Lattafa"]);
    linkVideo(db, asad(), "canal", 0, video("Asad, del canal"));
    // Quien modera tiene que saber que rechazarlo no lo quita.
    const [item] = listSuggestions("decided", 50);
    expect(item!.linked).toBe(true);
    decideVideo(item!, "rechazada");
    expect(mine()).toEqual(["Asad, del canal"]);
  });

  it("los de `HIDDEN` no se proponen, no se publican y dejan de verse", () => {
    const hide = (id: string) => db.prepare("INSERT INTO hidden_videos VALUES ('tiktok', ?)").run(id);
    hide("1");
    expect(suggestVideo(asad(), person("ana"), video("Asad", "1"))).toBe("quitado");
    suggestVideo(asad(), person("luis"), video("Asad", "2"));
    suggestVideo(asad(), person("jefa"), video("Asad", "3"), true);
    expect(suggested()).toEqual(["Asad"]);
    hide("2");
    hide("3");
    expect(decideVideo(waiting()[0]!, "publicada")).toBe("oculta");
    expect(waiting()).toHaveLength(1);
    expect(decideVideo(waiting()[0]!, "rechazada")).toBe("hecho");
    expect(suggested()).toEqual([]);
  });

  it("lo de quien modera se publica con su título, aunque esperara con otro", () => {
    suggestVideo(asad(), person("luis"), video("Asad, insulto"));
    expect(suggestVideo(asad(), person("jefa"), video("Reseña de Asad"), true)).toBe("publicada");
    expect(suggested()).toEqual(["Reseña de Asad"]);
    expect(waiting()).toEqual([]);
  });

  it("cargar el catálogo no recupera lo rechazado ni pierde lo publicado", () => {
    suggestVideo(asad(), person("ana"), video("Asad, sí", "1"));
    suggestVideo(asad(), person("luis"), video("Asad, no", "2"));
    const [yes, no] = waiting();
    decideVideo(yes!, "publicada");
    decideVideo(no!, "rechazada");
    seedDatabase(db);
    expect(suggested()).toEqual(["Asad, sí"]);
  });

  it("lo que publica una versión sin moderación durante un despliegue no se ve, y se puede proponer", () => {
    const old = () => {
      const { id } = db
        .prepare("INSERT INTO videos (platform, external_id, url, title) VALUES ('tiktok', ?, 'x', 'Asad, insulto') RETURNING id")
        .get(video("").externalId) as { id: number };
      db.prepare("INSERT INTO perfume_videos (perfume_id, video_id, origin, position, added_at) VALUES (?, ?, 'comunidad', 1, 1)").run(asad(), id);
      return id;
    };
    const id = old();
    const seen = () => [...listVideos(db, asad()), ...latestVideos(db, 100)].some((v) => v.title === "Asad, insulto");
    expect(seen()).toBe(false);
    // Ni su título vale para otra ficha.
    suggestVideo(khamrah(), person("jefa"), video("Khamrah y Asad"), true);
    expect(suggested(khamrah())).toEqual(["Khamrah y Asad"]);
    expect(suggestVideo(asad(), person("ana"), video("Reseña de Asad"))).toBe("espera");
    // Tampoco le quita el sitio al que trae la búsqueda.
    linkVideo(db, asad(), "busqueda", 0, video("Asad, de la búsqueda"));
    expect(listVideos(db, asad()).some((v) => v.title === "Asad, de la búsqueda")).toBe(true);
    // Al cargar el catálogo pasa a la espera, si no estaba ya.
    db.prepare("UPDATE perfume_videos SET origin = 'comunidad' WHERE video_id = ?").run(id);
    seedDatabase(db);
    expect(waiting().map((v) => v.video.title)).toEqual(["Reseña de Asad"]);
    decideVideo(waiting()[0]!, "rechazada");
    old();
    seedDatabase(db);
    expect(waiting()).toEqual([]);
    db.exec("DELETE FROM video_suggestions");
    old();
    seedDatabase(db);
    expect(waiting().map((v) => v.video.title)).toEqual(["Asad, insulto"]);
  });
});

it("lo que ya estaba publicado sin revisar pasa a la espera, y las puntuaciones se quedan", () => {
  const folder = mkdtempSync(join(tmpdir(), "perfuapp-"));
  const path = join(folder, "vieja.db");
  let old = openDatabase(path);
  try {
    old.exec(`
      -- La base tal como la dejaba la versión anterior.
      DROP TABLE added_perfumes; DROP TABLE email_links; DROP INDEX users_email; ALTER TABLE users DROP COLUMN email;
      DROP TRIGGER reviews_edited; ALTER TABLE reviews DROP COLUMN state; ALTER TABLE reviews DROP COLUMN decided_at; DROP TABLE video_suggestions;
      PRAGMA user_version = 6;
      INSERT INTO houses (id, slug, name, country) VALUES (1, 'casa', 'Casa', 'EAU');
      INSERT INTO perfumes (id, slug, house_id, name, gender, source) VALUES (1, 'casa-uno', 1, 'Uno', 'U', 'prueba');
      INSERT INTO users (id, username, password_hash, created_at) VALUES (1, 'ana', 'x', 0), (2, 'luis', 'x', 0);
      INSERT INTO reviews VALUES (1, 1, 8, 8, 8, 8, 'con texto', 5), (2, 1, 2, 2, 2, 2, '', 6);
      INSERT INTO videos (id, platform, external_id, url, title, channel) VALUES
        (1, 'tiktok', '1', 'https://www.tiktok.com/@canal/video/1', 'Uno, «sugerido» "así"', NULL),
        (2, 'tiktok', '2', 'https://www.tiktok.com/@canal/video/2', 'Uno, del canal', 'canal');
      INSERT INTO perfume_videos (perfume_id, video_id, origin, position, added_at) VALUES (1, 1, 'comunidad', 1, 7), (1, 2, 'canal', 1, 7);`);
    old.close();
    old = openDatabase(path);
    (globalThis as { __perfuappDb?: unknown }).__perfuappDb = old;
    expect(getReviews(1)).toMatchObject({ reviews: [], count: 1, average: { scent: 2 } });
    expect(listVideos(old, 1).map((v) => v.title)).toEqual(["Uno, del canal"]);
    seedDatabase(old);
    expect(listVideos(old, 1).map((v) => v.title)).toEqual(["Uno, del canal"]);
    expect(countWaiting()).toEqual({ reviews: 1, videos: 1 });
    const [item] = listSuggestions("waiting", 50);
    expect(item).toMatchObject({ username: null, seen: 7, video: video('Uno, «sugerido» "así"', "1") });
    expect(decideVideo(item!, "publicada")).toBe("hecho");
    expect(listVideos(old, 1).map((v) => v.title)).toEqual(["Uno, del canal", 'Uno, «sugerido» "así"']);
  } finally {
    old.close();
    rmSync(folder, { recursive: true });
  }
});

it("enseña lo que espera por orden de llegada, y lo revisado por la última decisión, en páginas", () => {
  const [ana, luis] = [person("ana"), person("luis")];
  expect(countWaiting()).toEqual({ reviews: 0, videos: 0 });
  saveReview(luis, asad(), ratings, "primera");
  saveReview(ana, asad(), ratings, "segunda");
  saveReview(ana, getPerfume("lattafa-khamrah")!.id, ratings, "");
  expect(countWaiting()).toEqual({ reviews: 2, videos: 0 });
  const [first, second] = listReviews("waiting", 50);
  expect([first!.body, second!.body]).toEqual(["primera", "segunda"]);
  expect(listReviews("waiting", 1).map((r) => r.body)).toEqual(["primera"]);
  decideReview(second!, "rechazada");
  decideReview(first!, "publicada");
  expect(countWaiting().reviews).toBe(0);
  const bodies = (limit: number, skip?: number) => listReviews("decided", limit, skip).map((r) => r.body);
  expect([bodies(50), bodies(1), bodies(1, 1)]).toEqual([["primera", "segunda"], ["primera"], ["segunda"]]);
  saveReview(person("jefa"), asad(), ratings, "de quien modera", true);
  expect(bodies(1)).toEqual(["de quien modera"]);
});

describe("quién modera", () => {
  const env = (MODERATORS?: string) => ({ NODE_ENV: "test", MODERATORS }) as NodeJS.ProcessEnv;
  const is = (username: string, list?: string) => isModerator({ username }, env(list));

  it("solo las cuentas de MODERATORS", () => {
    expect([is("ana"), is("ana", ""), is("ana", " , "), isModerator(null, env("ana"))]).toEqual([false, false, false, false]);
    expect([is("Ana", "luis, ANA"), is("luis", "luis,ana"), is("an", "ana"), is("ana2", "ana")]).toEqual([true, true, false, false]);
    // Para la base son dos cuentas distintas: que una modere no hace que modere la otra.
    expect([is("josé", "josé"), is("JOSé", "josé"), is("josÉ", "josé")]).toEqual([true, true, false]);
  });

  it("nadie puede crear una cuenta con ese nombre", async () => {
    vi.stubEnv("MODERATORS", "Jefa");
    expect(await registerUser("jefa", "clave-de-prueba")).toBeNull();
    expect(await registerUser("jefa2", "clave-de-prueba")).not.toBeNull();
  });

  it("al arrancar avisa si no hay nadie o si falta la cuenta", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const said = (list?: string) => {
      warn.mockClear();
      checkModerators(env(list));
      return warn.mock.calls.map(([line]) => String(line));
    };
    person("Jefa");
    expect(said("jefa")).toEqual([]);
    expect(said()).toEqual([expect.stringContaining("Sin MODERATORS")]);
    expect(said("jefa,otra")).toEqual([expect.stringContaining("«otra»")]);
  });
});
