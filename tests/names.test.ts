import { beforeAll, expect, it } from "vitest";
import { searchPerfumes } from "../src/server/catalog.ts";
import { isPrinted, isSure, matchGuesses } from "../src/server/vision/match.ts";
import { useTestDatabase } from "./helpers.ts";

/** Todo el catálogo, porque cada regla nueva acierta con los nombres en que se pensó y falla con otros. */
let all: { slug: string; name: string; house: string }[];
beforeAll(() => {
  all = useTestDatabase().prepare("SELECT p.slug, p.name, h.name AS house FROM perfumes p JOIN houses h ON h.id = p.house_id").all() as typeof all;
});

it.each([
  ["nombre casa", (name: string, house: string) => `${name} ${house}`],
  ["nombre de casa", (name: string, house: string) => `${name} de ${house}`],
])("buscado como «%s», cada perfume sale el primero y sin corregir nada", (_, write) => {
  const wrong = all.filter(({ slug, name, house }) => {
    const { items, corrected } = searchPerfumes({ q: write(name, house), limit: 1 });
    return items[0]?.slug !== slug || corrected !== null;
  });
  expect(wrong).toEqual([]);
});

it("la foto afirma cualquier perfume si se leen su casa y su nombre", () => {
  const wrong = all.filter(({ slug, name, house }) => {
    const guess = { house, name, text: `${house} ${name} Eau de Parfum 100 ml 3.4 FL. OZ.`.toUpperCase(), confidence: 0.9 };
    return !isPrinted(guess) || !isSure([guess]) || matchGuesses([guess], 1)[0]!.perfume.slug !== slug;
  });
  expect(wrong).toEqual([]);
});
