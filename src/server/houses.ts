import { getCards, type PerfumeCard } from "./catalog.ts";
import { getDb } from "./db.ts";

export interface House {
  slug: string;
  name: string;
  isArab: boolean;
  count: number;
}

/** Con menos perfumes la página tiene muy poco que decir: existe, pero no se le pide a Google que la muestre. */
export const HOUSE_WORTH_LISTING = 3;

const SELECT = `SELECT h.slug, h.name, h.is_arab, COUNT(*) AS count FROM houses h JOIN perfumes p ON p.house_id = h.id`;
type Row = { slug: string; name: string; is_arab: number; count: number };
const toHouse = (r: Row): House => ({ slug: r.slug, name: r.name, isArab: r.is_arab === 1, count: r.count });

/** Las casas que tienen al menos un perfume, por nombre. */
export function listHouses(): House[] {
  const rows = getDb().prepare(`${SELECT} GROUP BY h.id ORDER BY h.name COLLATE NOCASE`).all() as unknown as Row[];
  return rows.map(toHouse);
}

export function getHouse(slug: string): House | null {
  const row = getDb().prepare(`${SELECT} WHERE h.slug = ? GROUP BY h.id`).get(slug) as unknown as Row | undefined;
  return row ? toHouse(row) : null;
}

export function houseSlug(name: string): string | null {
  const row = getDb().prepare("SELECT slug FROM houses WHERE name = ?").get(name) as { slug: string } | undefined;
  return row?.slug ?? null;
}

export function housePerfumes(slug: string, limit: number, offset: number): PerfumeCard[] {
  const ids = (
    getDb()
      .prepare("SELECT p.id FROM perfumes p JOIN houses h ON h.id = p.house_id WHERE h.slug = ? ORDER BY p.name COLLATE NOCASE, p.id LIMIT ? OFFSET ?")
      .all(slug, limit, offset) as { id: number }[]
  ).map((r) => r.id);
  const cards = getCards(ids);
  return ids.map((id) => cards.get(id)!);
}
