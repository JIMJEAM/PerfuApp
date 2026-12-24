import sharp from "sharp";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { closeLabelReader, readLabel } from "../src/server/vision/label.ts";

type Reading = () => Promise<unknown>;
const lector = vi.hoisted(() => ({ opened: 0, closed: 0, atOnce: 0, most: 0, answers: [] as (() => Promise<unknown>)[] }));

/** Un lector que contesta lo que diga cada prueba: el de verdad se prueba en `vision.test.ts`. */
vi.mock("tesseract.js", () => ({
  PSM: {},
  createWorker: async () => {
    lector.opened++;
    return {
      setParameters: async () => {},
      recognize: async () => {
        lector.most = Math.max(lector.most, ++lector.atOnce);
        return (lector.answers.shift() ?? says(""))().finally(() => lector.atOnce--);
      },
      terminate: async () => void lector.closed++,
    };
  },
}));

const says = (text: string): Reading => async () => ({
  data: { blocks: [{ paragraphs: [{ lines: [{ words: text.split(" ").map((word) => ({ text: word, confidence: 90 })) }] }] }] },
});
const forever: Reading = () => new Promise(() => {});
const photo = await sharp({ create: { width: 30, height: 30, channels: 3, background: "#fff" } }).png().toBuffer();

beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
afterEach(async () => {
  vi.useRealTimers();
  await closeLabelReader();
  Object.assign(lector, { opened: 0, closed: 0, atOnce: 0, most: 0, answers: [] });
});

it("una foto que atasca al lector se abandona y la siguiente se lee con otro", async () => {
  lector.answers = [forever, says("KHAMRAH")];
  const stuck = expect(readLabel(photo, () => true)).rejects.toThrow(/tardó demasiado/);
  await vi.waitUntil(() => lector.atOnce === 1);
  await vi.advanceTimersByTimeAsync(9_000);
  await stuck;
  expect(await readLabel(photo, () => true)).toBe("KHAMRAH");
  expect(lector).toMatchObject({ opened: 2, closed: 1 });
});

it("lee las fotos de una en una, y que una falle no afecta a la otra", async () => {
  let fail = () => {};
  lector.answers = [() => new Promise((_, reject) => (fail = () => reject(new Error("rota")))), says("ASAD")];
  const both = Promise.allSettled([readLabel(photo, () => true), readLabel(photo, () => true)]);
  await vi.waitUntil(() => lector.atOnce === 1);
  // Tiempo de sobra para que la segunda llegara al lector si no esperara su turno.
  for (let i = 0; i < 5; i++) await sharp(photo).resize(1600, 1600).png().toBuffer();
  fail();
  const [first, second] = await both;
  expect(first.status).toBe("rejected");
  expect(second).toMatchObject({ status: "fulfilled", value: "ASAD" });
  expect(lector.most).toBe(1);
});

it("si ya tardó bastante no prueba de más maneras", async () => {
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const slow: Reading = () => ((now += 3_000), says("xx")());
  lector.answers = [slow, slow, slow, slow];
  expect(await readLabel(photo, () => false)).toBe("");
  vi.restoreAllMocks();
  expect(lector.answers).toHaveLength(2);
});

it("prueba de otras maneras hasta entender algo", async () => {
  lector.answers = [says("xx"), says("yy"), says("KHAMRAH")];
  expect(await readLabel(photo, (text) => text === "KHAMRAH")).toBe("KHAMRAH");
  expect(lector.answers).toEqual([]);
});
