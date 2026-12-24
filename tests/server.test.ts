import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { getPerfume, searchPerfumes } from "../src/server/catalog.ts";
import { comparePerfumes, dupeDirectory, findDupes, saveDupeVote } from "../src/server/dupes.ts";
import { seedDatabase } from "../src/server/seed.ts";
import { useTestDatabase } from "./helpers.ts";

let db: DatabaseSync;
beforeEach(() => {
  db = useTestDatabase();
});
const id = (slug: string) => getPerfume(slug)!.id;
const slugs = (filters: Parameters<typeof searchPerfumes>[0]) => searchPerfumes({ limit: 200, ...filters }).items.map((p) => p.slug);

describe("búsqueda", () => {
  it("ignora acentos y acepta prefijos", () => {
    expect(slugs({ q: "limmens" })).toContain("louis-vuitton-limmensite");
    expect(slugs({ q: "ALTHAIR" })[0]).toBe("parfums-de-marly-althair");
  });

  it("pone el nombre exacto antes que sus variantes", () => {
    expect(slugs({ q: "Sauvage" })[0]).toBe("dior-sauvage");
    expect(slugs({ q: "dior sauvage" })[0]).toBe("dior-sauvage");
    expect(slugs({ q: "salvo" })[0]).toBe("maison-alhambra-salvo");
    expect(slugs({ q: "sauvage elixir" })[0]).toBe("dior-sauvage-elixir");
  });

  it("encuentra por nombre en árabe", () => {
    expect(slugs({ q: "خمرة" })).toContain("lattafa-khamrah");
    // Con hamza y sin ella.
    expect(slugs({ q: "أسد" })[0]).toBe("lattafa-asad");
    expect(slugs({ q: "اسد" })[0]).toBe("lattafa-asad");
  });

  it("corrige erratas cuando no hay coincidencia exacta", () => {
    expect(slugs({ q: "bacarat" })).toContain("maison-francis-kurkdjian-baccarat-rouge-540");
  });

  it.each(["odyssey", "oddysey", "odisey", "odissey", "odyssy", "od", "odd", "oddy"])("«%s» enseña toda la línea Odyssey", (q) => {
    const found = searchPerfumes({ q, limit: 30 });
    expect(found.items.filter((p) => p.name.startsWith("Odyssey")).length).toBeGreaterThan(20);
    expect(found.items[0]!.name).toMatch(/^Odyssey/);
  });

  it.each([
    ["kamra", "lattafa-khamrah"],
    ["jawas", "rasasi-hawas-for-him"],
    ["savage", "dior-sauvage"],
    ["9pm", "afnan-9pm"],
    ["9 pm", "afnan-9pm"],
    ["club de nuit intens", "armaf-club-de-nuit-intense-man"],
    ["khamrah de lattafa", "lattafa-khamrah"],
    ["yara de lattafa", "lattafa-yara"],
    ["perfume asad de lattafa para hombre", "lattafa-asad"],
    ["dupe de aventus", "creed-aventus"],
    ["sauvage 100 ml", "dior-sauvage"],
    ["kamrah de latafa", "lattafa-khamrah"],
    ["la nuit", "yves-saint-laurent-la-nuit-de-lhomme"],
    ["bade'e al oud", "lattafa-badee-al-oud-oud-for-glory"],
    ["bade’e al oud", "lattafa-badee-al-oud-oud-for-glory"],
    ["lemale", "jean-paul-gaultier-le-male-le-parfum"],
    ["clubdenuit", "armaf-club-de-nuit-intense-man"],
    ["y", "yves-saint-laurent-y-eau-de-parfum"],
    ["y de ysl", "yves-saint-laurent-y-eau-de-parfum"],
    ["y edp", "yves-saint-laurent-y-eau-de-parfum"],
    ["libre ysl", "yves-saint-laurent-libre"],
    ["eau sauvage dior", "dior-eau-sauvage"],
    ["sauvage de dior", "dior-sauvage"],
    ["fakhar de lattafa", "lattafa-fakhar"],
    ["yara el", "lattafa-yara-elixir"],
    ["9 pm el", "afnan-9-pm-elixir"],
    ["khamrah d", "lattafa-khamrah-dukhan"],
  ])("«%s» da primero %s", (q, slug) => {
    expect(slugs({ q })[0]).toBe(slug);
  });

  it("dice qué buscó en realidad, y nada si estaba bien escrito", () => {
    expect(searchPerfumes({ q: "oddysey" }).corrected).toBe("odyssey");
    expect(searchPerfumes({ q: "odyssey" }).corrected).toBeNull();
    expect(searchPerfumes({ q: "xqzwvk" })).toMatchObject({ total: 0 });
    expect(searchPerfumes({ q: "kamrah de latafa" }).corrected).toBe("khamrah de lattafa");
    expect(searchPerfumes({ q: "khamrah de lattafa" }).corrected).toBeNull();
    expect(searchPerfumes({ q: "Luna Penhaligon's" })).toMatchObject({ total: 1, corrected: null });
  });

  it.each(["zz", "jadore"])("no convierte «%s» en algo que no tiene que ver", (q) => {
    expect(searchPerfumes({ q })).toMatchObject({ total: 0, corrected: null });
  });

  it("una frase con lo que une las palabras encuentra lo mismo que sin ello", () => {
    expect(slugs({ q: "perfume de vainilla" })).toEqual(slugs({ q: "vainilla" }));
    expect(slugs({ q: "bade'e al oud" })).toHaveLength(slugs({ q: "badee al oud" }).length);
  });

  it("combina lo escrito con los filtros sin perder el orden", () => {
    const all = slugs({ q: "oud" });
    const arab = slugs({ q: "oud", origin: "arabe" });
    expect(arab.length).toBeGreaterThan(10);
    expect(arab.length).toBeLessThan(searchPerfumes({ q: "oud" }).total);
    expect(all.filter((s) => arab.includes(s))).toEqual(arab.filter((s) => all.includes(s)));
  });

  it("encuentra notas en español y en inglés", () => {
    expect(slugs({ q: "vanilla" }).length).toBeGreaterThan(10);
    expect(slugs({ q: "pineapple" })).toContain("creed-aventus");
  });

  it("no devuelve todo el catálogo si solo hay signos", () => {
    expect(searchPerfumes({ q: "???" }).total).toBe(0);
    expect(searchPerfumes({ q: "   " }).total).toBe(searchPerfumes({}).total);
  });

  it("trata la sintaxis de FTS5 y SQL como texto", () => {
    for (const q of ['"', "NEAR(", "a* OR", "'; DROP TABLE perfumes; --", "(((", "-"]) {
      expect(() => searchPerfumes({ q })).not.toThrow();
    }
    expect(searchPerfumes({}).total).toBeGreaterThan(50);
  });

  it("incluye y excluye notas a la vez", () => {
    const found = searchPerfumes({ withNotes: ["vainilla", "canela"], withoutNotes: ["lavanda"], limit: 200 }).items;
    expect(found.length).toBeGreaterThan(0);
    for (const item of found) {
      const notes = getPerfume(item.slug)!.notes.map((n) => n.slug);
      expect(notes).toEqual(expect.arrayContaining(["vainilla", "canela"]));
      expect(notes).not.toContain("lavanda");
    }
  });

  it("pagina sin perder el total", () => {
    const all = searchPerfumes({ limit: 200 });
    const page = searchPerfumes({ limit: 10, offset: 10 });
    expect(page.total).toBe(all.total);
    expect(page.items.map((p) => p.id)).toEqual(all.items.slice(10, 20).map((p) => p.id));
  });
});

describe("dupes árabes", () => {
  it("respeta el porcentaje mínimo y el orden", () => {
    for (const min of [40, 60, 75, 85]) {
      const percents = findDupes(id("creed-aventus"), { min }).map((m) => m.percent);
      expect(percents.every((p) => p >= min)).toBe(true);
      expect(percents).toEqual([...percents].sort((a, b) => b - a));
    }
  });

  it("pone primero los pares documentados", () => {
    const first = (slug: string) => findDupes(id(slug))[0]!.perfume.slug;
    expect(first("creed-aventus")).toBe("armaf-club-de-nuit-intense-man");
    expect(first("parfums-de-marly-althair")).toBe("fragrance-world-liquid-brun");
    expect(first("maison-francis-kurkdjian-baccarat-rouge-540")).toBe("armaf-club-de-nuit-untold");
  });

  it("para un original solo devuelve casas árabes, y al revés", () => {
    expect(findDupes(id("creed-aventus")).every((m) => m.perfume.isArab)).toBe(true);
    expect(findDupes(id("lattafa-khamrah")).every((m) => !m.perfume.isArab)).toBe(true);
  });

  it("da el mismo porcentaje desde cualquiera de los dos lados", () => {
    const a = id("kilian-angels-share");
    const b = id("lattafa-khamrah");
    const forward = findDupes(a).find((m) => m.perfume.id === b)!.percent;
    expect(findDupes(b).find((m) => m.perfume.id === a)!.percent).toBe(forward);
    expect(comparePerfumes(a, b)!.percent).toBe(forward);
    expect(comparePerfumes(b, a)!.percent).toBe(forward);
  });

  it("nunca supera el tope si nadie ha comparado el par", () => {
    for (const { matches } of dupeDirectory(0)) {
      for (const m of matches) if (m.consensus === null) expect(m.percent).toBeLessThanOrEqual(70);
    }
  });

  it("incorpora los votos y permite corregirlos", () => {
    db.prepare("INSERT INTO users (username, password_hash, created_at) VALUES ('ana', 'x', 0)").run();
    const a = id("creed-aventus");
    const b = id("armaf-club-de-nuit-intense-man");
    const before = comparePerfumes(a, b)!;
    saveDupeVote(1, a, b, 10);
    const low = comparePerfumes(a, b)!;
    saveDupeVote(1, a, b, 100);
    const high = comparePerfumes(a, b)!;
    expect(low.percent).toBeLessThan(before.percent);
    expect(high.percent).toBeGreaterThan(low.percent);
    expect(high.votes).toBe(1);
  });
});

describe("carga inicial", () => {
  it("se puede repetir sin duplicar ni borrar datos de usuarios", () => {
    db.prepare("INSERT INTO users (username, password_hash, created_at) VALUES ('ana', 'x', 0)").run();
    saveDupeVote(1, id("creed-aventus"), id("al-haramain-laventure"), 80);
    const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
    const tables = ["perfumes", "houses", "perfume_notes", "perfume_accords", "perfume_search", "dupe_sources", "videos", "perfume_videos", "dupe_votes"];
    const before = tables.map(count);
    seedDatabase(db);
    expect(tables.map(count)).toEqual(before);
  });

  it("quita la cita que ya no está en la lista y conserva los votos del par", () => {
    db.prepare("INSERT INTO users (username, password_hash, created_at) VALUES ('ana', 'x', 0)").run();
    const [original, dupe] = [id("tom-ford-tobacco-vanille"), id("lattafa-khamrah")];
    db.prepare("INSERT INTO dupe_sources VALUES (?, ?, 'Retirada', 'https://example.com')").run(original, dupe);
    saveDupeVote(1, original, dupe, 60);
    seedDatabase(db);
    expect(db.prepare("SELECT COUNT(*) AS n FROM dupe_sources WHERE original_id = ? AND dupe_id = ?").get(original, dupe)).toMatchObject({ n: 0 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM dupe_votes").get()).toMatchObject({ n: 1 });
  });
});
