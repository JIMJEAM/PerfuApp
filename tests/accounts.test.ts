import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkCredentials, createSession, destroySession, registerUser, userForToken } from "../src/server/auth.ts";
import { getPerfume } from "../src/server/catalog.ts";
import { collectionStatus, getCollection, getReviews, ownReview, saveReview, setCollection } from "../src/server/community.ts";
import { allow, clientIp } from "../src/server/rate-limit.ts";
import { useTestDatabase } from "./helpers.ts";

let db: DatabaseSync;
beforeEach(() => {
  db = useTestDatabase();
});
const PASSWORD = "clave-de-prueba";

describe("cuentas", () => {
  it("crea la cuenta, entra con la clave correcta y rechaza la incorrecta", async () => {
    const user = await registerUser("ana", PASSWORD);
    expect(await checkCredentials("ana", PASSWORD)).toEqual(user);
    expect(await checkCredentials("ana", "otra-clave")).toBeNull();
    expect(await checkCredentials("nadie", PASSWORD)).toBeNull();
  });

  it("no permite dos usuarios que solo difieren en mayúsculas", async () => {
    await registerUser("Ana", PASSWORD);
    expect(await registerUser("ana", PASSWORD)).toBeNull();
  });

  it("no guarda la clave ni el token en claro", async () => {
    const user = (await registerUser("ana", PASSWORD))!;
    const token = createSession(user.id);
    const stored = JSON.stringify([db.prepare("SELECT * FROM users").all(), db.prepare("SELECT * FROM sessions").all()]);
    expect(stored).not.toContain(PASSWORD);
    expect(stored).not.toContain(token);
  });

  it("la sesión deja de valer al salir o al caducar", async () => {
    const user = (await registerUser("ana", PASSWORD))!;
    const [first, second] = [createSession(user.id), createSession(user.id)];
    expect(userForToken(first)).toEqual(user);
    destroySession(first);
    expect(userForToken(first)).toBeNull();
    db.prepare("UPDATE sessions SET expires_at = 1").run();
    expect(userForToken(second)).toBeNull();
    expect(userForToken(undefined)).toBeNull();
  });
});

describe("comunidad", () => {
  const ratings = { scent: 8, longevity: 6, sillage: 4, value: 10 };

  it("cada persona tiene una reseña por perfume y el promedio la refleja", async () => {
    const ana = (await registerUser("ana", PASSWORD))!;
    const luis = (await registerUser("luis", PASSWORD))!;
    const perfume = getPerfume("lattafa-asad")!.id;
    expect(getReviews(perfume)).toEqual({ reviews: [], average: null, count: 0 });
    saveReview(ana.id, perfume, { ...ratings, scent: 2 }, "primera");
    saveReview(ana.id, perfume, ratings, "corregida", true);
    saveReview(luis.id, perfume, { ...ratings, scent: 4 }, "");
    const { reviews, average, count } = getReviews(perfume);
    expect(ownReview(ana.id, perfume)).toMatchObject({ scent: 8, body: "corregida" });
    expect(ownReview(99, perfume)).toBeNull();
    expect(count).toBe(2);
    expect(average!.scent).toBe(6);
    expect(reviews.map((r) => r.body)).toEqual(["corregida"]);
  });

  it("las puntuaciones sin texto no esconden las reseñas escritas", () => {
    const perfume = getPerfume("lattafa-asad")!.id;
    const add = db.prepare("INSERT INTO users (username, password_hash, created_at) VALUES (?, 'x', 0) RETURNING id");
    const person = (name: string) => (add.get(name) as { id: number }).id;
    saveReview(person("escribe"), perfume, ratings, "Dura toda la noche", true);
    for (let i = 0; i < 35; i++) saveReview(person(`puntua${i}`), perfume, ratings, "");
    const { reviews, count } = getReviews(perfume);
    expect(reviews.map((r) => r.username)).toEqual(["escribe"]);
    expect(count).toBe(36);
  });

  it("mueve un perfume entre estantes y lo quita", async () => {
    const ana = (await registerUser("ana", PASSWORD))!;
    const perfume = getPerfume("lattafa-asad")!.id;
    setCollection(ana.id, perfume, "quiero");
    setCollection(ana.id, perfume, "tengo");
    expect(collectionStatus(ana.id, perfume)).toBe("tengo");
    const shelves = getCollection(ana.id);
    expect([shelves.tengo.length, shelves.quiero.length, shelves.probe.length]).toEqual([1, 0, 0]);
    setCollection(ana.id, perfume, null);
    expect(collectionStatus(ana.id, perfume)).toBeNull();
  });
});

describe("límite de intentos", () => {
  it("corta al pasar el tope y se reinicia con la ventana", () => {
    const from = (chain: string | null, hops?: string) =>
      clientIp(new Headers(chain === null ? {} : { "x-forwarded-for": chain }), { NODE_ENV: "test", ...(hops && { PROXY_HOPS: hops }) });
    // Lo que escribe quien entra queda delante de lo que añade el proxy.
    expect(from("1.1.1.1, 9.9.9.9")).toBe("9.9.9.9");
    expect(from("1.1.1.1, 9.9.9.9, 5.5.5.5", "2")).toBe("9.9.9.9");
    expect(from("9.9.9.9", "2")).toBe("9.9.9.9");
    expect(from(null)).toBe("local");
    // Todas las direcciones de una misma red IPv6 son la misma conexión.
    expect(from("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(from("2001:0DB8:0001:0002:ffff:1:2:3")).toBe("2001:db8:1:2::/64");
    expect(from("2001:db8:1:3::1")).not.toBe(from("2001:db8:1:2::1"));
    expect(from("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(from("::ffff:9.9.9.9")).toBe("9.9.9.9");
    expect(from("no es una dirección")).toBe("no es una dirección");
    const tries = [1, 2, 3].map(() => allow("prueba", 2, 1000, 5000));
    expect(tries).toEqual([true, true, false]);
    expect(allow("otra", 2, 1000, 5000)).toBe(true);
    expect(allow("prueba", 2, 1000, 6000)).toBe(true);
  });

  it("el registro dice una sola vez, y a medias, qué dirección se usa", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const first = async (...chains: string[]) => {
      vi.resetModules();
      log.mockClear();
      const fresh = await import("../src/server/rate-limit.ts");
      for (const chain of chains) fresh.clientIp(new Headers({ "x-forwarded-for": chain }), { NODE_ENV: "test" });
      return log.mock.calls.map(([line]) => line);
    };
    expect(await first("1.1.1.1, 9.8.7.6", "5.5.5.5")).toEqual(["[red] X-Forwarded-For trae 2; se usa 9.8.x.x"]);
    expect(await first("2001:db8:1:2:aaaa::1")).toEqual(["[red] X-Forwarded-For trae 1; se usa 2001:db8:…"]);
    // Lo que inventa quien entra no llega al registro, aunque tenga forma de dirección.
    for (const text of ["cualquier texto", "5512345678.19900101.1.1", "aaaaaaaa:b:c/64", "9.8.7.6/64"])
      expect(await first(text)).toEqual(["[red] X-Forwarded-For trae 1; se usa una que no es válida"]);
    expect(await first("")).toEqual(["[red] No llega X-Forwarded-For: todos cuentan como una sola conexión"]);
    log.mockRestore();
  });
});
