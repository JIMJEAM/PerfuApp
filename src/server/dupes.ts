import { inverseFrequency, type Profile, profileOf, similarity, type SimilarityResult } from "../core/similarity.ts";
import type { Composition, Layer } from "../core/types.ts";
import { getCards, type PerfumeCard } from "./catalog.ts";
import { getDb, rememberCatalog, rememberUntilChange } from "./db.ts";

export interface DupeMatch extends SimilarityResult {
  perfume: PerfumeCard;
  citedBy: { name: string; url: string }[];
}

interface Entry extends Composition {
  id: number;
  isArab: boolean;
}

/** Por debajo de esto dos perfumes comparten muy poco para llamarlo parecido. */
const FLOOR = 35;

const pairKey = (original: number, dupe: number) => `${original}:${dupe}`;

function loadCatalog(): Map<number, Entry> {
  const db = getDb();
  const entries = new Map<number, Entry>();
  const perfumes = db
    .prepare("SELECT p.id, h.is_arab FROM perfumes p JOIN houses h ON h.id = p.house_id")
    .all() as { id: number; is_arab: number }[];
  for (const p of perfumes) entries.set(p.id, { id: p.id, isArab: p.is_arab === 1, notes: [], accords: [] });
  const notes = db
    .prepare("SELECT pn.perfume_id, pn.layer, n.slug FROM perfume_notes pn JOIN notes n ON n.id = pn.note_id")
    .all() as unknown as { perfume_id: number; layer: Layer; slug: string }[];
  for (const n of notes) entries.get(n.perfume_id)?.notes.push({ slug: n.slug, layer: n.layer });
  const accords = db.prepare("SELECT perfume_id, accord, weight FROM perfume_accords").all() as {
    perfume_id: number; accord: string; weight: number;
  }[];
  for (const a of accords) entries.get(a.perfume_id)?.accords.push({ id: a.accord, weight: a.weight });
  return entries;
}

type Profiles = Map<number, Profile & { id: number; isArab: boolean }>;

/** Todo el catálogo listo para comparar. */
const loadProfiles = (): Profiles =>
  rememberCatalog("perfiles", () => {
    const catalog = [...loadCatalog().values()];
    const idf = inverseFrequency(catalog);
    return new Map(catalog.map((p) => [p.id, { id: p.id, isArab: p.isArab, ...profileOf(p, idf) }]));
  });

function loadEvidence(perfumeId: number) {
  const db = getDb();
  const sources = new Map<string, { name: string; url: string }[]>();
  const votes = new Map<string, number[]>();
  for (const row of db
    .prepare("SELECT original_id, dupe_id, source_name, source_url FROM dupe_sources WHERE original_id = ?1 OR dupe_id = ?1")
    .all(perfumeId) as { original_id: number; dupe_id: number; source_name: string; source_url: string }[]) {
    const key = pairKey(row.original_id, row.dupe_id);
    sources.set(key, [...(sources.get(key) ?? []), { name: row.source_name, url: row.source_url }]);
  }
  for (const row of db
    .prepare("SELECT original_id, dupe_id, score FROM dupe_votes WHERE original_id = ?1 OR dupe_id = ?1")
    .all(perfumeId) as { original_id: number; dupe_id: number; score: number }[]) {
    const key = pairKey(row.original_id, row.dupe_id);
    votes.set(key, [...(votes.get(key) ?? []), row.score]);
  }
  return { sources, votes };
}

/**
 * Para un original devuelve los perfumes árabes que se le parecen; para un árabe,
 * los originales a los que recuerda. Ordenado de mayor a menor porcentaje.
 */
export function findDupes(
  perfumeId: number,
  options: { min?: number; limit?: number } = {},
  catalog: Profiles = loadProfiles(),
): DupeMatch[] {
  const target = catalog.get(perfumeId);
  if (!target) return [];
  const { sources, votes } = loadEvidence(perfumeId);
  const min = Math.max(options.min ?? FLOOR, FLOOR);

  const scored = [...catalog.values()]
    .filter((c) => c.isArab !== target.isArab)
    .map((candidate) => {
      const key = target.isArab ? pairKey(candidate.id, target.id) : pairKey(target.id, candidate.id);
      const citedBy = sources.get(key) ?? [];
      const result = similarity(target, candidate, {
        sources: citedBy.length,
        votes: votes.get(key) ?? [],
      });
      return { id: candidate.id, citedBy, result };
    })
    .filter((m) => m.result.percent >= min)
    .sort((a, b) => b.result.percent - a.result.percent || a.id - b.id)
    .slice(0, options.limit ?? 24);

  const cards = getCards(scored.map((m) => m.id));
  return scored.map((m) => ({ ...m.result, citedBy: m.citedBy, perfume: cards.get(m.id)! }));
}

/** Parecido entre dos perfumes concretos, sin importar de qué casa sean. */
export function comparePerfumes(aId: number, bId: number): (SimilarityResult & { citedBy: DupeMatch["citedBy"] }) | null {
  const catalog = loadProfiles();
  const a = catalog.get(aId);
  const b = catalog.get(bId);
  if (!a || !b) return null;
  const { sources, votes } = loadEvidence(aId);
  const keys = [pairKey(aId, bId), pairKey(bId, aId)];
  const citedBy = keys.flatMap((k) => sources.get(k) ?? []);
  const result = similarity(a, b, {
    sources: citedBy.length,
    votes: keys.flatMap((k) => votes.get(k) ?? []),
  });
  return { ...result, citedBy };
}

/** Originales con su mejor dupe árabe por encima del mínimo pedido. */
export function dupeDirectory(min: number): { original: PerfumeCard; matches: DupeMatch[] }[] {
  return rememberUntilChange(`directorio:${min}`, () => {
    const ids = (
      getDb().prepare("SELECT p.id FROM perfumes p JOIN houses h ON h.id = p.house_id WHERE h.is_arab = 0 ORDER BY h.name, p.name").all() as { id: number }[]
    ).map((r) => r.id);
    const cards = getCards(ids);
    const profiles = loadProfiles();
    return ids
      .map((id) => ({ original: cards.get(id)!, matches: findDupes(id, { min, limit: 4 }, profiles) }))
      .filter((row) => row.matches.length > 0);
  });
}

export function saveDupeVote(userId: number, originalId: number, dupeId: number, score: number): void {
  getDb()
    .prepare(
      `INSERT INTO dupe_votes (user_id, original_id, dupe_id, score) VALUES (?, ?, ?, ?)
       ON CONFLICT DO UPDATE SET score = excluded.score`,
    )
    .run(userId, originalId, dupeId, score);
}
