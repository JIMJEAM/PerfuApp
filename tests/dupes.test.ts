import type { DatabaseSync } from "node:sqlite";
import { beforeAll, describe, expect, it } from "vitest";
import { ARAB_PERFUMES } from "../data/arab-perfumes.ts";
import { DUPES, SOURCES, type SourceId } from "../data/dupes.ts";
import { NOTES } from "../data/notes.ts";
import { ARAB_HOUSES, PERFUMES } from "../data/perfumes.ts";
import { noteCredit } from "../src/core/credit.ts";
import { getPerfume } from "../src/server/catalog.ts";
import { dupeDirectory, findDupes } from "../src/server/dupes.ts";
import { perfumeSlug } from "../src/server/ingest.ts";
import { loadScento } from "../src/server/scento.ts";
import { useTestDatabase } from "./helpers.ts";

const slugOf = (p: { house: string; name: string }) => perfumeSlug(p.house, p.name);

describe("pares con fuente", () => {
  it("van de un original a un árabe, sin repetirse", () => {
    const db = useTestDatabase();
    const isArab = (slug: string) =>
      (db.prepare("SELECT h.is_arab AS a FROM perfumes p JOIN houses h ON h.id = p.house_id WHERE p.slug = ?").get(slug) as { a: number } | undefined)?.a;
    for (const [original, dupe] of DUPES) expect([original, isArab(original), dupe, isArab(dupe)]).toEqual([original, 0, dupe, 1]);
    expect(new Set(DUPES.map(([o, d]) => `${o} ${d}`)).size).toBe(DUPES.length);
  });

  it("cada par cita al menos una fuente y nunca dos páginas de la misma casa", () => {
    for (const [original, dupe, sources] of DUPES) {
      const names = sources.map((id) => SOURCES[id].name.replace(" (blog)", ""));
      expect([original, dupe, names.length > 0]).toEqual([original, dupe, true]);
      expect([original, dupe, new Set(names).size]).toEqual([original, dupe, names.length]);
    }
  });

  it("no sobran fuentes sin usar", () => {
    const used = new Set(DUPES.flatMap(([, , sources]) => sources));
    expect((Object.keys(SOURCES) as SourceId[]).filter((id) => !used.has(id))).toEqual([]);
  });
});

describe("árabes que llegaron con sus dupes", () => {
  it("son de casas árabes, con notas conocidas en las tres capas, y no repiten otra ficha", () => {
    const others = new Set([...PERFUMES, ...loadScento()].map(slugOf));
    for (const p of ARAB_PERFUMES) {
      const notes = [p.top, p.heart, p.base].map((layer) => layer.split(" ").filter(Boolean));
      expect([p.name, p.house in ARAB_HOUSES, others.has(slugOf(p)), notes.every((layer) => layer.length > 0)]).toEqual([p.name, true, false, true]);
      expect([p.name, notes.flat().filter((n) => !(n in NOTES))]).toEqual([p.name, []]);
    }
    expect(new Set(ARAB_PERFUMES.map(slugOf)).size).toBe(ARAB_PERFUMES.length);
  });

  it("todos son dupe de algún original", () => {
    const dupes = new Set(DUPES.map(([, dupe]) => dupe));
    expect(ARAB_PERFUMES.map(slugOf).filter((slug) => !dupes.has(slug))).toEqual([]);
  });

  it("cada ficha dice de quién son sus notas", () => {
    expect(noteCredit("editorial")).toBeNull();
    expect(noteCredit("https://www.scento.com/perfumes/x")).toEqual({ name: "Scento Team, scento.com", openData: true });
    expect(noteCredit("https://www.armaf.ae/products/x")).toEqual({ name: "Armaf (armaf.ae)", openData: false });
    // Un sitio sin nombre propio sale con su dominio: aquí todos deben tenerlo.
    expect(ARAB_PERFUMES.filter((p) => noteCredit(p.source)!.name === new URL(p.source).hostname.replace("www.", ""))).toEqual([]);
  });
});

describe("porcentajes", () => {
  let db: DatabaseSync;
  const best = (slug: string) => {
    const id = (db.prepare("SELECT id FROM perfumes WHERE slug = ?").get(slug) as { id: number }).id;
    return findDupes(id, { min: 60 })[0];
  };
  beforeAll(() => {
    db = useTestDatabase();
  });

  it.each([
    ["yves-saint-laurent-libre", ["maison-alhambra-libbra", "maison-alhambra-leonie"]],
    ["jean-paul-gaultier-le-male-le-parfum", ["maison-alhambra-glacier-le-noir"]],
    ["jean-paul-gaultier-scandal-pour-homme", ["armaf-odyssey-mandarin-sky"]],
    ["givenchy-linterdit", ["maison-alhambra-lintrude"]],
  ])("%s encuentra su dupe con el mínimo de 60 %%", (original, expected) => {
    const match = best(original);
    expect(expected).toContain(match?.perfume.slug);
    expect(match!.citedBy.length).toBeGreaterThan(0);
  });

  it("ningún par sin fuente queda por delante del dupe citado", () => {
    for (const original of new Set(DUPES.map(([o]) => o))) {
      const [first] = findDupes(getPerfume(original)!.id, { limit: 1 });
      expect([original, first!.citedBy.length > 0]).toEqual([original, true]);
    }
  });

  it("el directorio muestra más de ochenta originales con el mínimo de 60 %", () => {
    expect(dupeDirectory(60).length).toBeGreaterThan(80);
  });
});
