import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enter, moderateReview, moderateVideo, review } from "../src/app/actions.ts";
import type { SessionUser } from "../src/server/auth.ts";
import { getPerfume } from "../src/server/catalog.ts";
import { getReviews, ownReview, saveReview } from "../src/server/community.ts";
import { listReviews, listSuggestions, suggestVideo } from "../src/server/moderation.ts";
import { useTestDatabase } from "./helpers.ts";

/** Quien hace la petición: lo único de Next.js que miran estas acciones. */
let visitor: SessionUser | null = null;
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("../src/app/session.ts", () => ({ currentUser: async () => visitor }));

let db: DatabaseSync;
beforeEach(() => {
  db = useTestDatabase();
  vi.stubEnv("MODERATORS", "jefa");
});
afterEach(() => void vi.unstubAllEnvs());

const person = (username: string) => ({
  ...(db.prepare("INSERT INTO users (username, password_hash, created_at) VALUES (?, 'x', 0) RETURNING id, username").get(username) as unknown as SessionUser),
});
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
};
const RATINGS = { scent: 8, longevity: 6, sillage: 4, value: 10 };
const scores = { scent: "8", longevity: "6", sillage: "4", value: "10" };

it("si alguien escribe su correo como usuario, se le dice que no va ahí", async () => {
  const error = async (username: string) => (await enter({}, form({ username, password: "clave-de-prueba" }))).error;
  expect(await error("ana@example.com")).toBe("Aquí va tu nombre de usuario, no tu correo.");
  expect(await error("ana lópez")).toMatch(/sin espacios/);
});

describe("acciones de moderar", () => {
  it("solo las hace quien modera", async () => {
    const asad = getPerfume("lattafa-asad")!.id;
    const [ana, jefa] = [person("ana"), person("jefa")];
    saveReview(ana.id, asad, RATINGS, "Dura todo el día");
    suggestVideo(asad, ana.id, {
      platform: "tiktok", externalId: "7000000000000000001", url: "https://www.tiktok.com/@canal/video/7000000000000000001",
      title: "Asad", channel: null, thumbnail: null, durationS: null, publishedAt: null, language: null,
    });
    const [[text], [video]] = [listReviews("waiting", 1), listSuggestions("waiting", 1)];
    const act = async (verdict: string) => [
      await moderateReview(text!, {}, form({ verdict })), await moderateVideo(video!, {}, form({ verdict })),
    ];
    const states = () => [ownReview(ana.id, asad)!.state, db.prepare("SELECT state FROM video_suggestions").get()!.state];

    for (visitor of [null, ana]) {
      expect(await act("publicada")).toEqual(Array(2).fill({ error: "Tu cuenta no modera." }));
      expect(states()).toEqual(["espera", "espera"]);
    }
    visitor = jefa;
    expect((await act("espera")).every((r) => r.error)).toBe(true);
    expect(states()).toEqual(["espera", "espera"]);
    expect(await act("publicada")).toEqual(Array(2).fill({ ok: "Publicado" }));
    expect(states()).toEqual(["publicada", "publicada"]);
  });

  it("al enviar una reseña, solo la de quien modera sale publicada", async () => {
    const asad = getPerfume("lattafa-asad")!.id;
    for (const name of ["ana", "jefa"]) {
      visitor = person(name);
      expect(await review("lattafa-asad", {}, form({ ...scores, body: `De ${name}`, state: "publicada" }))).toEqual({ ok: "Reseña guardada." });
    }
    expect(getReviews(asad).reviews.map((r) => r.body)).toEqual(["De jefa"]);
  });
});
