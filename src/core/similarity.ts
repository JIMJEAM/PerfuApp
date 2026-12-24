import { LAYER_WEIGHT } from "./accords.ts";
import type { AccordWeight, Composition } from "./types.ts";

export type Confidence = "alta" | "media" | "baja";

export interface SimilarityResult {
  /** Porcentaje final, 0–100. */
  percent: number;
  /** Parecido calculado a partir de notas y acordes, 0–100. */
  composition: number;
  notes: number;
  accords: number;
  /** Lo que dicen fuentes y votos, 0–100. Null si nadie los ha comparado. */
  consensus: number | null;
  sources: number;
  votes: number;
  confidence: Confidence;
}

export interface Evidence {
  /** Fuentes independientes que citan el par como dupe. */
  sources: number;
  /** Votos de usuarios que olieron ambos, 0–100. */
  votes: number[];
}

/** Tope para pares que nadie ha comparado: una lista de notas parecida no prueba que huelan igual. */
export const UNCONFIRMED_CAP = 0.7;
const COMPOSITION_SHARE = 0.4;
const PRIOR_WEIGHT_IN_VOTES = 5;

/** Frecuencia inversa: compartir oud dice más que compartir almizcle. */
export function inverseFrequency(catalog: Composition[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of catalog) {
    for (const slug of new Set(item.notes.map((n) => n.slug))) {
      counts.set(slug, (counts.get(slug) ?? 0) + 1);
    }
  }
  const total = catalog.length;
  return new Map([...counts].map(([slug, n]) => [slug, Math.log(1 + total / n)]));
}

/** Lo de un perfume que no depende de con quién se compare. */
export interface Profile {
  notes: Map<string, number>;
  accords: Map<string, number>;
}
export const profileOf = (item: Composition, idf: Map<string, number>): Profile => ({
  notes: noteVector(item, idf),
  accords: accordVector(item.accords),
});

function noteVector(item: Composition, idf: Map<string, number>): Map<string, number> {
  const vector = new Map<string, number>();
  for (const { slug, layer } of item.notes) {
    const value = LAYER_WEIGHT[layer] * (idf.get(slug) ?? 1);
    vector.set(slug, Math.max(vector.get(slug) ?? 0, value));
  }
  return vector;
}

function accordVector(accords: AccordWeight[]): Map<string, number> {
  return new Map(accords.map((a) => [a.id, a.weight]));
}

function cosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [key, value] of a) {
    dot += value * (b.get(key) ?? 0);
    normA += value * value;
  }
  for (const value of b.values()) normB += value * value;
  return normA === 0 || normB === 0 ? 0 : dot / Math.sqrt(normA * normB);
}

/** Lo que aporta que varias fuentes independientes citen el mismo par. */
export function sourcePrior(sources: number): number {
  if (sources <= 0) return 0;
  if (sources === 1) return 75;
  if (sources === 2) return 84;
  return 90;
}

export function similarity(a: Profile, b: Profile, evidence: Evidence = { sources: 0, votes: [] }): SimilarityResult {
  const notes = cosine(a.notes, b.notes) * 100;
  const accords = cosine(a.accords, b.accords) * 100;
  const composition = (notes + accords) / 2;

  const { sources, votes } = evidence;
  const voteSum = votes.reduce((sum, v) => sum + v, 0);
  /** Mezcla un punto de partida con los votos: pesa como 5 y cada voto real lo va desplazando. */
  const withVotes = (start: number) =>
    (start * PRIOR_WEIGHT_IN_VOTES + voteSum) / (PRIOR_WEIGHT_IN_VOTES + votes.length);
  let consensus: number | null = null;
  let percent: number;
  if (sources > 0) {
    consensus = withVotes(sourcePrior(sources));
    percent = composition * COMPOSITION_SHARE + consensus * (1 - COMPOSITION_SHARE);
  } else {
    // Sin fuentes se parte del porcentaje sin confirmar, para que un voto bajo nunca lo suba.
    percent = withVotes(composition * UNCONFIRMED_CAP);
    if (votes.length > 0) consensus = voteSum / votes.length;
  }
  const proof = sources + votes.length / 3;
  return {
    percent: Math.round(percent),
    composition: Math.round(composition),
    notes: Math.round(notes),
    accords: Math.round(accords),
    consensus: consensus === null ? null : Math.round(consensus),
    sources,
    votes: votes.length,
    confidence: proof >= 2 ? "alta" : proof > 0 ? "media" : "baja",
  };
}
