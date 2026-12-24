import { describe, expect, it } from "vitest";
import { loadBrands, mergeBrands, readGender, readNotes, readStore, readTitle, type StoreProduct } from "../src/server/brands.ts";
import { NOTES } from "../data/notes.ts";
import { BRAND_STORES } from "../data/brands.ts";
import { perfumeSlug } from "../src/server/ingest.ts";

const armaf = BRAND_STORES.find((s) => s.house === "Armaf")!;
const product = (title: string, extra: Partial<StoreProduct> = {}): StoreProduct => ({
  title, type: "", tags: [], html: "", images: ["https://cdn.shopify.com/a.png"], url: "https://armaf.com/products/x", ...extra,
});
const LISTED = "<p>Top Notes: Bergamot, Mandarin</p><p>Heart Notes: Jasmine, Rose</p><p>Base Notes: Vanilla, Musk</p>";

describe("catálogos de las marcas", () => {
  it.each([
    ["Armaf Odyssey Mandarin Sky Eau De Parfum 100ml", "Odyssey Mandarin Sky", "EDP"],
    ["ODYSSEY AQUA EDP 100 ML", "Odyssey Aqua", "EDP"],
    ["Club De Nuit Intense Man EDT", "Club de Nuit Intense Man", "EDT"],
  ])("de «%s» queda «%s»", (title, name, concentration) => {
    expect(readTitle(title, "Armaf")).toEqual({ name, concentration });
  });

  it("lee las notas de una lista y las de una frase en orden", () => {
    expect(readNotes(LISTED)).toEqual({ top: ["bergamota", "mandarina"], heart: ["jazmin", "rosa"], base: ["vainilla", "almizcle"], told: false });
    const told = readNotes("<p>Opening with lemon and bergamot, the heart reveals ginger, resting on a base of amber and cedar.</p>");
    expect(told).toMatchObject({ top: ["limon", "bergamota"], heart: ["jengibre"], told: true });
    expect(told!.base).toContain("ambar");
  });

  it("si la descripción no reparte las notas no se las inventa", () => {
    expect(readNotes("<p>A luxurious scent for every occasion, with vanilla.</p>")).toBeNull();
    expect(readNotes("")).toBeNull();
  });

  it("dice qué nota no conoce", () => {
    const unknown: string[] = [];
    readNotes(LISTED.replace("Mandarin", "Kryptonite"), (item) => unknown.push(item));
    expect(unknown).toEqual(["kryptonite"]);
  });

  it("sabe para quién es sin confundir «woman» con «man»", () => {
    expect(readGender(product("Club de Nuit Woman"))).toBe("F");
    expect(readGender(product("Club de Nuit Intense Man"))).toBe("M");
    expect(readGender(product("Odyssey Aqua", { tags: ["Men", "Women"] }))).toBe("U");
    expect(readGender(product("Odyssey Aqua"))).toBeUndefined();
  });

  it("deja fuera lo que no es un perfume o no tiene foto", () => {
    const names = readStore(armaf, [
      product("Odyssey Aqua EDP", { html: LISTED }), product("Odyssey Aqua Body Spray"), product("Odyssey Gift Set"), product("Odyssey Mega", { images: [] }),
      product("Odyssey Homme", { html: "<p>Deodorant for men</p>" }),
    ]).map((p) => p.name);
    expect(names).toEqual(["Odyssey Aqua"]);
  });

  it("une dos tiendas en un perfume y se queda con la que dice las notas", () => {
    const [one, ...rest] = mergeBrands([
      readStore(armaf, [product("Odyssey Aqua EDP")]),
      readStore(armaf, [product("Armaf Odyssey Aqua", { html: LISTED, url: "https://armafperfume.com/products/aqua", images: ["https://cdn.shopify.com/b.png"] })]),
    ]);
    expect(rest).toEqual([]);
    expect(one).toMatchObject({ top: "bergamota mandarina", source: "https://armafperfume.com/products/aqua", concentration: "EDP" });
    expect(one!.images).toEqual(["https://cdn.shopify.com/a.png", "https://cdn.shopify.com/b.png"]);
  });

  it("dos perfumes distintos con las mismas notas copiadas se quedan sin ellas", () => {
    const merged = mergeBrands([readStore(armaf, [product("Aqua", { html: LISTED }), product("Bucephalus", { html: LISTED })])]);
    expect(merged.map((p) => p.top)).toEqual(["", ""]);
  });

  it("lo guardado usa notas que existen, tiene foto y no repite fichas", () => {
    const brands = loadBrands();
    expect(brands.length).toBeGreaterThan(1000);
    const notes = new Set(brands.flatMap((p) => [p.top, p.heart, p.base].join(" ").split(" ").filter(Boolean)));
    expect([...notes].filter((slug) => !(slug in NOTES))).toEqual([]);
    expect(brands.filter((p) => p.images.length === 0 || !p.source.startsWith("https://"))).toEqual([]);
    expect(new Set(brands.map((p) => perfumeSlug(p.house, p.name))).size).toBe(brands.length);
  });
});
