import type { SQLInputValue } from "node:sqlite";
import { closestWords, isGeneric, normalize, soundKey, textSimilarity } from "../core/text.ts";
import type { AccordWeight, Gender, Layer, PerfumeNote, Season } from "../core/types.ts";
import { getDb, rememberUntilChange } from "./db.ts";

export interface PerfumeCard {
  id: number;
  slug: string;
  name: string;
  nameAr: string | null;
  house: string;
  isArab: boolean;
  gender: Gender | null;
  year: number | null;
  concentration: string | null;
  accords: AccordWeight[];
  /** Foto del frasco en el sitio de quien la publica. */
  image: string | null;
}

export interface PerfumeDetail extends PerfumeCard {
  country: string | null;
  notes: PerfumeNote[];
  seasons: Season[];
  notesVerified: boolean;
  source: string;
  /** La página de donde es la foto. */
  photoPage: string | null;
}

interface Row {
  id: number; slug: string; name: string; name_ar: string | null; house: string; is_arab: number;
  gender: Gender | null; year: number | null; concentration: string | null; accords: string; image: string | null;
}

const CARD_COLUMNS = `
  p.id, p.slug, p.name, p.name_ar, h.name AS house, h.is_arab, p.gender, p.year, p.concentration,
  (SELECT json_group_array(json_object('id', accord, 'weight', weight))
     FROM (SELECT accord, weight FROM perfume_accords WHERE perfume_id = p.id ORDER BY weight DESC)) AS accords,
  (SELECT url FROM perfume_photos WHERE perfume_id = p.id ORDER BY position LIMIT 1) AS image`;
const FROM = "FROM perfumes p JOIN houses h ON h.id = p.house_id";

const toCard = (row: Row): PerfumeCard => ({
  id: row.id, slug: row.slug, name: row.name, nameAr: row.name_ar, house: row.house,
  isArab: row.is_arab === 1, gender: row.gender, year: row.year, concentration: row.concentration,
  accords: JSON.parse(row.accords) as AccordWeight[], image: row.image,
});

export interface CatalogFilters {
  q?: string | undefined;
  /** Debe llevar todas estas notas. */
  withNotes?: string[] | undefined;
  /** No puede llevar ninguna de estas. */
  withoutNotes?: string[] | undefined;
  accord?: string | undefined;
  gender?: Gender | undefined;
  season?: Season | undefined;
  origin?: "arabe" | "otros" | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
}

/** Las palabras de nombres y casas, y después las de las notas. En cada grupo, primero las que llevan más perfumes. */
const vocabulary = () =>
  rememberUntilChange("vocabulario", () => {
    const rows = getDb().prepare("SELECT term, col FROM perfume_words ORDER BY doc DESC, term").all() as { term: string; col: string }[];
    const names = rows.filter((r) => r.col !== "notes");
    const notes = rows.filter((r) => r.col === "notes");
    return [...new Set([...names, ...notes].map((r) => r.term))].map((word) => ({ word, sound: soundKey(word) }));
  });

/** De un texto con ruido, las palabras propias de algún nombre o casa del catálogo, en su orden y sin repetir. */
export function knownWords(text: string): string {
  const known = new Set(vocabulary().map((v) => v.word));
  return [...new Set(normalize(text).split(" "))].filter((word) => word.length > 2 && known.has(word) && !isGeneric(word)).join(" ");
}

/** Lo que se buscó, con cada palabra que no existe en el catálogo cambiada por las que se le parecen. */
function spell(text: string): { word: string; options: string[] }[] {
  const known = vocabulary();
  return normalize(text).split(" ").filter(Boolean).map((word) => ({
    word, options: known.some((v) => v.word.startsWith(word)) ? [word] : closestWords(word, known),
  }));
}

interface TextMatch {
  /** De mejor a peor. */
  ids: number[];
  /** Lo que se buscó en realidad, si hubo que corregir la escritura. */
  corrected: string | null;
}

/** Perfumes cuyo nombre, casa o notas llevan todas las palabras, aunque estén a medio escribir o con erratas. */
function matchText(text: string): TextMatch {
  const terms = spell(text);
  if (terms.length === 0) return { ids: [], corrected: null };
  const understood = terms.every((t) => t.options.length > 0);
  // Las comillas anulan la sintaxis de FTS5 y el asterisco busca por el comienzo de la palabra.
  const query = terms.map((t) => `(${t.options.map((o) => `"${o}"*`).join(" OR ")})`).join(" AND ");
  const found = understood
    ? (getDb()
        .prepare(
          `SELECT p.id, p.name, h.name AS house,
             (SELECT COUNT(*) FROM perfume_videos v WHERE v.perfume_id = p.id)
             + (SELECT COUNT(*) FROM dupe_sources d WHERE d.original_id = p.id)
             + (SELECT COUNT(*) FROM dupe_sources d WHERE d.dupe_id = p.id) AS talked
           FROM perfume_search s JOIN perfumes p ON p.id = s.rowid JOIN houses h ON h.id = p.house_id
           WHERE perfume_search MATCH ? ORDER BY bm25(perfume_search, 10, 6, 1)`,
        )
        .all(query) as { id: number; name: string; house: string; talked: number }[])
    : [];
  if (found.length === 0) return { ids: fuzzyIds(text, 12), corrected: null };

  const wanted = terms.map((t) => t.options[0]!).join(" ");
  /** «9 PM» y «9pm» son el mismo nombre. */
  const tight = (label: string) => label.replaceAll(" ", "");
  const starts = (label: string, word: string) => ` ${label}`.includes(` ${word}`);
  /** El nombre exacto va antes que sus variantes, y lo que se llama así antes que lo que solo lo lleva en las notas. */
  const rank = ({ name, house }: { name: string; house: string }) => {
    const label = normalize(name);
    const full = `${normalize(house)} ${label}`;
    if ([label, full].some((l) => tight(l) === tight(wanted))) return 0;
    if (label.startsWith(wanted)) return 1;
    if (terms.every((t) => t.options.some((o) => starts(full, o)))) return 2;
    return 3;
  };
  const ids = found
    .map((p, order) => ({ ...p, rank: rank(p), order }))
    // A igualdad, primero el perfume del que más se habla: el que tiene videos y fuentes que lo comparan.
    .sort((a, b) => a.rank - b.rank || b.talked - a.talked || a.order - b.order)
    .map((p) => p.id);
  return { ids, corrected: terms.some((t) => t.options[0] !== t.word) ? wanted : null };
}

/** Si ni corrigiendo palabra por palabra hay resultados, compara el nombre entero por trigramas. */
function fuzzyIds(text: string, limit: number): number[] {
  const rows = getDb().prepare(`SELECT p.id, p.name, h.name AS house ${FROM}`).all() as unknown as {
    id: number; name: string; house: string;
  }[];
  return rows
    .map((r) => ({
      id: r.id,
      score: Math.max(textSimilarity(text, r.name), textSimilarity(text, `${r.house} ${r.name}`)),
    }))
    .filter((r) => r.score >= 0.38)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((r) => r.id);
}

export function searchPerfumes(filters: CatalogFilters): { items: PerfumeCard[]; total: number; corrected: string | null } {
  const db = getDb();
  const where: string[] = [];
  const params: SQLInputValue[] = [];
  let order = "h.name, p.name";
  const orderParams: SQLInputValue[] = [];

  const text = filters.q?.trim();
  let corrected: string | null = null;
  if (text) {
    const match = matchText(text);
    corrected = match.corrected;
    const ids = JSON.stringify(match.ids);
    where.push("p.id IN (SELECT value FROM json_each(?))");
    params.push(ids);
    order = "(SELECT key FROM json_each(?) WHERE value = p.id)";
    orderParams.push(ids);
  }
  const hasNote = "SELECT 1 FROM perfume_notes pn JOIN notes n ON n.id = pn.note_id WHERE pn.perfume_id = p.id AND n.slug = ?";
  for (const slug of filters.withNotes ?? []) {
    where.push(`EXISTS (${hasNote})`);
    params.push(slug);
  }
  for (const slug of filters.withoutNotes ?? []) {
    where.push(`NOT EXISTS (${hasNote})`);
    params.push(slug);
  }
  if (filters.accord) {
    // Solo cuenta si el acorde se nota: al menos 12 % de la composición.
    where.push("EXISTS (SELECT 1 FROM perfume_accords a WHERE a.perfume_id = p.id AND a.accord = ? AND a.weight >= 0.12)");
    params.push(filters.accord);
  }
  if (filters.gender) {
    where.push("p.gender = ?");
    params.push(filters.gender);
  }
  if (filters.season) {
    where.push("EXISTS (SELECT 1 FROM perfume_seasons s WHERE s.perfume_id = p.id AND s.season = ?)");
    params.push(filters.season);
  }
  if (filters.origin) where.push(filters.origin === "arabe" ? "h.is_arab = 1" : "h.is_arab = 0");

  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const { total } = db.prepare(`SELECT COUNT(*) AS total ${FROM} ${clause}`).get(...params) as { total: number };
  const rows = db
    .prepare(`SELECT ${CARD_COLUMNS} ${FROM} ${clause} ORDER BY ${order} LIMIT ? OFFSET ?`)
    .all(...params, ...orderParams, filters.limit ?? 48, filters.offset ?? 0) as unknown as Row[];
  return { items: rows.map(toCard), total, corrected };
}

export function getPerfume(slug: string): PerfumeDetail | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT ${CARD_COLUMNS}, h.country, p.notes_verified, p.source,
         (SELECT page FROM perfume_photos WHERE perfume_id = p.id ORDER BY position LIMIT 1) AS photo_page ${FROM} WHERE p.slug = ?`,
    )
    .get(slug) as unknown as
    | (Row & { country: string | null; notes_verified: number; source: string; photo_page: string | null })
    | undefined;
  if (!row) return null;
  const notes = db
    .prepare(
      `SELECT n.slug, n.label, pn.layer FROM perfume_notes pn JOIN notes n ON n.id = pn.note_id
       WHERE pn.perfume_id = ? ORDER BY pn.position`,
    )
    .all(row.id) as unknown as { slug: string; label: string; layer: Layer }[];
  const seasons = db.prepare("SELECT season FROM perfume_seasons WHERE perfume_id = ?").all(row.id) as {
    season: Season;
  }[];
  return {
    ...toCard(row),
    country: row.country,
    notes: notes.map((n) => ({ ...n })),
    seasons: seasons.map((s) => s.season),
    notesVerified: row.notes_verified === 1,
    source: row.source,
    photoPage: row.photo_page,
  };
}

export function getCards(ids: number[]): Map<number, PerfumeCard> {
  const rows = getDb()
    .prepare(`SELECT ${CARD_COLUMNS} ${FROM} WHERE p.id IN (SELECT value FROM json_each(?))`)
    .all(JSON.stringify(ids)) as unknown as Row[];
  return new Map(rows.map((r) => [r.id, toCard(r)]));
}

export function listNotes(): { slug: string; label: string }[] {
  const rows = getDb()
    .prepare("SELECT slug, label FROM notes n WHERE EXISTS (SELECT 1 FROM perfume_notes WHERE note_id = n.id)")
    .all() as { slug: string; label: string }[];
  return rows.map((r) => ({ ...r })).sort((a, b) => a.label.localeCompare(b.label, "es"));
}

export function listSlugs(): string[] {
  return (getDb().prepare("SELECT slug FROM perfumes ORDER BY slug").all() as { slug: string }[]).map((r) => r.slug);
}
