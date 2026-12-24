import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { POST } from "../src/app/api/vision/identify/route.ts";
import { useTestDatabase } from "./helpers.ts";

/** Consultas al respaldo que aún no tienen respuesta. */
let asked: (() => void)[] = [];
let photo: Uint8Array<ArrayBuffer>;

beforeAll(async () => {
  useTestDatabase();
  photo = await sharp({ create: { width: 60, height: 60, channels: 3, background: "#a33" } }).jpeg().toBuffer().then((bytes) => new Uint8Array(bytes));
});
beforeEach(() => {
  // Solo el respaldo, aunque el modelo local esté descargado.
  vi.stubEnv("VISION_PROVIDER", "openrouter");
  vi.stubEnv("OPENROUTER_API_KEY", "clave-de-prueba");
  asked = [];
  vi.stubGlobal("fetch", () => new Promise((answer) => {
    const content = JSON.stringify({ text: "LATTAFA KHAMRAH", house: "Lattafa", name: "Khamrah", confidence: 1 });
    asked.push(() => answer(Response.json({ choices: [{ message: { content } }] })));
  }));
});
afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const send = (ip: string, body: BodyInit = photo, signal?: AbortSignal) =>
  POST(new Request("http://localhost/api/vision/identify", { method: "POST", body, headers: { "x-forwarded-for": ip }, signal }));

it("mientras el respaldo contesta, pasan las fotos siguientes", async () => {
  const sent = [1, 2, 3, 4].map((n) => send(`10.0.0.${n}`));
  // Con dos lugares, las otras dos solo llegan si las primeras dejaron el suyo.
  await vi.waitUntil(() => asked.length === 4, 5_000);
  for (const answer of asked) answer();
  for (const response of await Promise.all(sent)) {
    expect(response.status).toBe(200);
    const { candidates } = await response.json();
    expect(candidates[0]).toMatchObject({ sure: true, perfume: { slug: "lattafa-khamrah" } });
  }
});

it("un «ocupado» no gasta un intento", async () => {
  const statuses = async (count: number) => {
    const sent = Promise.all(Array.from({ length: count }, () => send("10.0.1.1").then((response) => response.status)));
    const answering = setInterval(() => asked.splice(0).forEach((answer) => answer()), 5);
    return (await sent.finally(() => clearInterval(answering))).sort();
  };
  // Dos lugares y seis en la fila; las otras siete de las quince permitidas quedan sin gastar.
  expect(await statuses(15)).toEqual([...Array<number>(8).fill(200), ...Array<number>(7).fill(503)]);
  expect(await statuses(7)).toEqual(Array<number>(7).fill(200));
  expect(await statuses(1)).toEqual([429]);
});

it("quien cerró la página ya no gasta una consulta", async () => {
  expect((await send("10.0.2.1", photo, AbortSignal.abort())).status).toBe(499);
  expect(asked).toEqual([]);
});

it("rechaza lo que no es una foto", async () => {
  expect((await send("10.0.3.1", "hola")).status).toBe(415);
  expect((await send("10.0.3.1", new Uint8Array(7 * 1024 * 1024))).status).toBe(413);
});
