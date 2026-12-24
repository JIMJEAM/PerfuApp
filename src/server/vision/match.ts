import { distinctiveWords, normalize, textCoverage, textSimilarity } from "../../core/text.ts";
import { getCards, type PerfumeCard } from "../catalog.ts";
import { getDb } from "../db.ts";
import type { VisionGuess } from "./types.ts";

/**
 * Lo que dice casi cualquier frasco no ayuda a distinguirlo: «Y Eau de Parfum» se compara como «Y». La casa tampoco, que
 * se compara aparte: las letras de «Lattafa» no son media palabra de «Layaan».
 */
const distinctive = (text: string, house: string) =>
  distinctiveWords(normalize(text).replace(normalize(house), " ")).join(" ");

/** Salvo que la casa sea parte del nombre: «Mon Guerlain» se quedaría en «Mon» y «Eilish», de Billie Eilish, en nada. */
function houseToDrop(name: string, house: string): string {
  const [n, h] = [normalize(name), normalize(house)];
  return h.includes(n) || (n.includes(h) && distinctive(name, house).length < 4) ? "" : house;
}

/** Con menos de esto, lo leído es casualidad. */
const MIN_READ = 0.45;
/** Un frasco algo parecido sí se enseña: la persona lo reconoce de un vistazo. */
const MIN_SCORE = 0.2;

/** El nombre que da el modelo está escrito en el empaque: no lo dedujo de la forma del frasco. */
export const isPrinted = ({ name, text }: VisionGuess): boolean => Boolean(name && text && textCoverage(name, text) >= 0.8);

export interface VisionCandidate {
  perfume: PerfumeCard;
  /** 0–100 */
  score: number;
}

/**
 * Cruza lo que vio el modelo con el catálogo; así nunca devuelve un perfume inventado. Lo leído y lo parecido son pistas
 * distintas: si las dos señalan el mismo frasco, su puntuación sube por encima de la de cada una.
 */
export function matchGuesses(guesses: VisionGuess[], limit = 5): VisionCandidate[] {
  const rows = getDb()
    .prepare("SELECT p.id, p.slug, p.name, h.name AS house FROM perfumes p JOIN houses h ON h.id = p.house_id")
    .all() as { id: number; slug: string; name: string; house: string }[];
  // `whole`: cuánto del nombre completo se lee, con las palabras genéricas incluidas.
  const best = new Map<number, { score: number; whole: number }>();
  for (const guess of guesses) {
    if (!guess.name && !guess.text) continue;
    for (const row of rows) {
      let score = 0;
      let whole = 0;
      if (guess.name) {
        score = whole = textSimilarity(guess.name, row.name);
        if (guess.house) score = score * 0.75 + textSimilarity(guess.house, row.house) * 0.25;
      } else if (guess.text) {
        const house = houseToDrop(row.name, row.house);
        const name = textCoverage(distinctive(row.name, house), distinctive(guess.text, house));
        whole = textCoverage(row.name, guess.text);
        // Con la casa y unas letras sueltas del nombre no basta.
        score = name < 0.4 ? 0 : name * 0.7 + textCoverage(row.house, guess.text) * 0.3;
      }
      score *= guess.confidence ?? 1;
      if (score >= MIN_READ && score > (best.get(row.id)?.score ?? 0)) best.set(row.id, { score, whole });
    }
  }
  const looks = new Map(guesses.flatMap((g) => (g.slug ? [[g.slug, g.confidence ?? 1] as const] : [])));
  for (const { id, slug } of rows) {
    const look = looks.get(slug);
    if (look === undefined) continue;
    const read = best.get(id);
    best.set(id, { score: 1 - (1 - look) * (1 - (read?.score ?? 0)), whole: read?.whole ?? 0 });
  }
  // A igual puntuación, el que se lee entero: «Dior Sauvage» no es «Eau Sauvage». Y entre esos, el más largo: la etiqueta
  // «Yara Tous» también contiene «Yara».
  const length = new Map(rows.map((r) => [r.id, r.name.length]));
  const top = [...best]
    .filter(([, b]) => b.score >= MIN_SCORE)
    .sort((a, b) => b[1].score - a[1].score || b[1].whole - a[1].whole || length.get(b[0])! - length.get(a[0])!)
    .slice(0, limit);
  const cards = getCards(top.map(([id]) => id));
  return top.map(([id, { score }]) => ({ perfume: cards.get(id)!, score: Math.round(score * 100) }));
}
