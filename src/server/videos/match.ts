import type { DatabaseSync } from "node:sqlite";
import { ALIASES, KNOWN_LINES, NEEDS_HOUSE } from "../../../data/aliases.ts";
import { BRAND_STORES } from "../../../data/brands.ts";
import { mentionsHouse, mentionsPerfume, mentionsWholeName, withoutNames } from "./relevance.ts";

export interface CatalogEntry {
  id: number;
  slug: string;
  name: string;
  house: string;
  /** Vino del catálogo de una marca o del panel: nadie revisó si su nombre se confunde con otra cosa. */
  unreviewed: boolean;
}

const brandHosts = new Set(BRAND_STORES.map((store) => store.host));

export const catalogEntries = (db: DatabaseSync): CatalogEntry[] =>
  (
    db
      .prepare(
        `SELECT p.id, p.slug, p.name, h.name AS house, p.source, EXISTS (SELECT 1 FROM added_perfumes WHERE perfume_id = p.id) AS added
         FROM perfumes p JOIN houses h ON h.id = p.house_id`,
      )
      .all() as unknown as (Omit<CatalogEntry, "unreviewed"> & { source: string; added: number })[]
  ).map(({ source, added, ...p }) => ({
    ...p, unreviewed: source !== "editorial" && !ALIASES[p.slug] && (added === 1 || brandHosts.has(new URL(source).hostname)),
  }));

/** Las marcas repiten nombres corrientes («Soul», «Victory»): cuenta si aparece entero y con la casa o con una línea conocida. */
const mentionsUnreviewed = (title: string, p: CatalogEntry) =>
  mentionsWholeName(title, p.name) && (KNOWN_LINES.test(p.name) || mentionsHouse(title, p.house));

/** De qué perfumes del catálogo habla un título. */
export function perfumesIn(title: string, catalog: CatalogEntry[]): CatalogEntry[] {
  const found = catalog.filter((p) =>
    p.unreviewed ? mentionsUnreviewed(title, p) : mentionsPerfume(title, p) && (!NEEDS_HOUSE.has(p.slug) || mentionsHouse(title, p.house)),
  );
  // «Kismet Angel» no es «Kismet», ni el «Black Saffron» de Armaf es el de Byredo: ante un nombre que contiene a este, de su
  // misma casa o de la única casa que se nombra, este solo cuenta si aparece también por su lado.
  return found.filter((p) => {
    const named = mentionsHouse(title, p.house);
    const rivals = found.filter(
      (o) => o !== p && (o.house === p.house ? p.unreviewed : !named && mentionsHouse(title, o.house)) && mentionsWholeName(o.name, p.name),
    );
    return rivals.length === 0 || mentionsWholeName(withoutNames(title, rivals.map((o) => o.name)), p.name);
  });
}
