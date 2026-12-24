import type { DatabaseSync } from "node:sqlite";
import { beforeAll, describe, expect, it } from "vitest";
import { HOUSE_GENDERS, PERFUME_GENDERS, SCENTO_NOTES } from "../data/scento.ts";
import { NOTES } from "../data/notes.ts";
import { ACCORDS } from "../src/core/accords.ts";
import { normalize } from "../src/core/text.ts";
import { getPerfume, searchPerfumes } from "../src/server/catalog.ts";
import { findDupes } from "../src/server/dupes.ts";
import { perfumeSlug } from "../src/server/ingest.ts";
import { loadScento, parseCsv, readScento } from "../src/server/scento.ts";
import { useTestDatabase } from "./helpers.ts";

const perfumes = loadScento();
const HEAD = "slug,name,house,concentration,family,subfamily,top_notes,heart_notes,base_notes,character_words,seasons,time_of_day,page_url";
const row = (top: string) => `${HEAD}\nx,Prueba :,Kilian Paris,,,,${top},Wood; Woody notes,Musk,,autumn; winter,,https://www.scento.com/perfumes/x\n`;

describe("lectura del CSV de Scento", () => {
  it("respeta comas, comillas y saltos dentro de un campo", () => {
    expect(parseCsv('a,b,c\r\n"uno, dos","di ""hola""",\n"x\ny",,z')).toEqual([
      { a: "uno, dos", b: 'di "hola"', c: "" },
      { a: "x\ny", b: "", c: "z" },
    ]);
  });

  it("trae los 244 perfumes con notas en las tres capas y temporada", () => {
    expect(perfumes).toHaveLength(244);
    expect(new Set(perfumes.map((p) => perfumeSlug(p.house, p.name))).size).toBe(244);
    for (const p of perfumes) {
      expect([p.name, p.notes.top.length > 0, p.notes.heart.length > 0, p.notes.base.length > 0, p.seasons.length > 0])
        .toEqual([p.name, true, true, true, true]);
      expect(p.source).toMatch(/^https:\/\/www\.scento\.com\/perfumes\//);
    }
    expect(perfumes.map((p) => p.name)).toContain("Love, Don't Be Shy");
  });

  it("limpia nombres, une las notas que aquí son la misma y deja vacío lo que no consta", () => {
    const [p] = readScento(row("Bergamot; Cedarwood"));
    expect(p).toMatchObject({ house: "Kilian", name: "Prueba", notes: { top: ["bergamota", "cedro"], heart: ["maderas"] } });
    expect(p!.concentration).toBeUndefined();
  });

  it("si una versión nueva trae notas desconocidas, las dice todas en vez de perderlas", () => {
    expect(() => readScento(row("Bergamot; Unobtainium; Kryptonite"))).toThrow(/Unobtainium, Kryptonite/);
  });
});

describe("tablas de traducción", () => {
  it("apuntan a notas, acordes y perfumes que existen", () => {
    expect(Object.values(SCENTO_NOTES).filter((slug) => !(slug in NOTES))).toEqual([]);
    expect(Object.values(NOTES).flatMap(([, , accords]) => Object.keys(accords)).filter((id) => !(id in ACCORDS))).toEqual([]);
    const slugs = new Set(perfumes.map((p) => perfumeSlug(p.house, p.name)));
    expect(Object.keys(PERFUME_GENDERS).filter((slug) => !slugs.has(slug))).toEqual([]);
    const houses = new Set(perfumes.map((p) => p.house));
    expect(Object.keys(HOUSE_GENDERS).filter((house) => !houses.has(house))).toEqual([]);
  });

  it("no hay dos notas con el mismo nombre", () => {
    for (const language of [0, 1] as const) {
      const names = Object.values(NOTES).map((n) => normalize(n[language]));
      expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
    }
  });
});

describe("catálogo ampliado", () => {
  let db: DatabaseSync;
  beforeAll(() => {
    db = useTestDatabase();
  });

  it("suma lo nuevo sin tocar las fichas propias", () => {
    const count = (where: string) => (db.prepare(`SELECT COUNT(*) AS n FROM perfumes WHERE ${where}`).get() as { n: number }).n;
    expect(count("source = 'editorial'")).toBe(82);
    expect(count("source LIKE 'https://www.scento.com/%'")).toBe(222);
    // Está en los dos: se queda la ficha propia.
    expect(getPerfume("kilian-angels-share")).toMatchObject({ source: "editorial", year: 2020 });
    expect(getPerfume("kilian-paris-angels-share")).toBeNull();
  });

  it("los nuevos se buscan, dicen su fuente y, si nadie los compara, no pasan del 70 %", () => {
    expect(searchPerfumes({ q: "scandal pour homme" }).items[0]!.slug).toBe("jean-paul-gaultier-scandal-pour-homme");
    const perfume = getPerfume("jean-paul-gaultier-scandal-pour-homme")!;
    expect(perfume.source).toBe("https://www.scento.com/perfumes/scandal-pour-homme-jean-paul-gaultier");
    const matches = findDupes(perfume.id);
    expect(matches.every((m) => m.perfume.isArab)).toBe(true);
    const uncited = matches.filter((m) => m.citedBy.length === 0);
    expect(uncited.length).toBeGreaterThan(0);
    for (const match of uncited) expect(match.percent).toBeLessThanOrEqual(70);
  });

  it("acepta perfumes sin género y no los cuela en ese filtro", () => {
    const { slug } = db.prepare("SELECT slug FROM perfumes WHERE gender IS NULL LIMIT 1").get() as { slug: string };
    expect(getPerfume(slug)!.gender).toBeNull();
    const total = (gender?: "M" | "F" | "U") => searchPerfumes({ gender }).total;
    expect(total("M") + total("F") + total("U")).toBeLessThan(total());
  });

  it("Amouage cuenta como original, con su país", () => {
    expect(getPerfume("amouage-reflection-man")).toMatchObject({ isArab: false, country: "Omán" });
  });
});
