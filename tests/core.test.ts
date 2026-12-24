import { describe, expect, it } from "vitest";
import { deriveAccords } from "../src/core/accords.ts";
import { type Evidence, inverseFrequency, profileOf, similarity as compare, UNCONFIRMED_CAP } from "../src/core/similarity.ts";
import { slugify, textSimilarity } from "../src/core/text.ts";
import { safePath } from "../src/app/params.ts";
import type { Composition } from "../src/core/types.ts";

const make = (slugs: string[], accord: string): Composition => ({
  notes: slugs.map((slug) => ({ slug, layer: "heart" })),
  accords: [{ id: accord, weight: 1 }],
});
const rare = make(["oud", "almizcle"], "oud");
const common = make(["limon", "almizcle"], "citrico");
const other = make(["rosa", "almizcle"], "rosa");
const idf = inverseFrequency([rare, common, other]);
const similarity = (a: Composition, b: Composition, evidence?: Evidence) => compare(profileOf(a, idf), profileOf(b, idf), evidence);

describe("similitud", () => {
  it("da 100 de composición a dos perfumes idénticos, pero topa el porcentaje sin confirmar", () => {
    const r = similarity(rare, rare);
    expect(r.composition).toBe(100);
    expect(r.percent).toBe(UNCONFIRMED_CAP * 100);
    expect(r.confidence).toBe("baja");
  });

  it("no depende del orden de los perfumes", () => {
    expect(similarity(rare, common)).toEqual(similarity(common, rare));
  });

  it("pesa más compartir una nota rara que una común", () => {
    const sharesRare = similarity(make(["oud", "x"], "a"), make(["oud", "y"], "b")).notes;
    const sharesCommon = similarity(make(["almizcle", "x"], "a"), make(["almizcle", "y"], "b")).notes;
    expect(sharesRare).toBeGreaterThan(sharesCommon);
  });

  it("sube con más fuentes y se mantiene entre 0 y 100", () => {
    const at = (sources: number) => similarity(rare, rare, { sources, votes: [] }).percent;
    expect(at(1)).toBeGreaterThan(at(0));
    expect(at(3)).toBeGreaterThan(at(1));
    expect(similarity(rare, rare, { sources: 9, votes: Array(500).fill(100) }).percent).toBeLessThanOrEqual(100);
  });

  it("deja que muchos votos corrijan a las fuentes", () => {
    const before = similarity(rare, common, { sources: 3, votes: [] }).percent;
    const after = similarity(rare, common, { sources: 3, votes: Array(40).fill(20) }).percent;
    expect(after).toBeLessThan(before - 25);
  });

  it("un voto bajo baja y uno alto sube, haya fuentes o no", () => {
    for (const sources of [0, 1, 3]) {
      const at = (votes: number[]) => similarity(rare, common, { sources, votes }).percent;
      expect(at([0])).toBeLessThan(at([]));
      expect(at([0, 0])).toBeLessThan(at([0]));
      expect(at([100])).toBeGreaterThan(at([]));
    }
  });

  it("aguanta perfumes sin notas", () => {
    const empty: Composition = { notes: [], accords: [] };
    expect(similarity(empty, rare).percent).toBe(0);
  });
});

describe("acordes", () => {
  it("suman 1 y el fondo pesa más que la salida", () => {
    const accords = deriveAccords([
      { layer: "top", accords: { citrico: 1 } },
      { layer: "base", accords: { oud: 1 } },
    ]);
    expect(accords[0]!.id).toBe("oud");
    expect(accords.reduce((s, a) => s + a.weight, 0)).toBeCloseTo(1);
  });
});

describe("texto", () => {
  it("genera slugs limpios", () => {
    expect(slugify("Kilian Angels' Share")).toBe("kilian-angels-share");
    expect(slugify("Maison Alhambra B.A.D Femme")).toBe("maison-alhambra-bad-femme");
    expect(slugify("Louis Vuitton L’Immensité")).toBe("louis-vuitton-limmensite");
  });

  it("tolera erratas", () => {
    expect(textSimilarity("bacarat rouge", "Baccarat Rouge 540")).toBeGreaterThan(0.6);
    expect(textSimilarity("bacarat rouge", "Hawas for Him")).toBeLessThan(0.1);
  });
});

describe("regreso tras entrar", () => {
  it("acepta rutas propias", () => {
    for (const path of ["/coleccion", "/perfumes/lattafa-asad", "/comparar?a=creed-aventus&b=lattafa-asad"]) {
      expect(safePath(path, "/x")).toBe(path);
    }
  });

  it("rechaza todo lo que el navegador llevaría a otro sitio", () => {
    for (const value of [
      "//malo.com", "/\\malo.com", "/\t/malo.com", "/\n/malo.com", "/.//malo.com", "/x/..//malo.com",
      "https://malo.com", "javascript:alert(1)", "", null, undefined,
    ]) expect(safePath(value, "/coleccion")).toBe("/coleccion");
  });
});
