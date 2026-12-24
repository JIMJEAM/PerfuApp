/** Minúsculas, sin acentos ni signos: «L'Immensité» → «l immensite». */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Quita los tamaños: «100 ml», «3.4 fl. oz», «13FLOZ». */
export const withoutSizes = (text: string) => text.replace(/(?<![\p{L}\d])\d+([.,]\d+)?\s*(ml|(fl\.?\s*)?oz)(?!\p{L})/giu, " ");

export function slugify(text: string): string {
  return normalize(text.replace(/['’.]/g, "")).replace(/ /g, "-");
}

export function trigrams(text: string): Set<string> {
  const padded = `  ${normalize(text)} `;
  const grams = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) grams.add(padded.slice(i, i + 3));
  return grams;
}

/** Parecido entre textos, 0–1. Tolera erratas («bacarat» ≈ «baccarat»). */
export const textSimilarity = (a: string, b: string): number => similarityOf(trigrams(a), trigrams(b));

function shared(a: Set<string>, b: Set<string>): number {
  if (a.size > b.size) return shared(b, a);
  let count = 0;
  for (const gram of a) if (b.has(gram)) count++;
  return count;
}

/** Lo mismo que `textSimilarity`, con los trigramas ya calculados. */
export const similarityOf = (a: Set<string>, b: Set<string>): number =>
  a.size === 0 || b.size === 0 ? 0 : (2 * shared(a, b)) / (a.size + b.size);

/**
 * Letras que hay que cambiar, poner, quitar o intercambiar para ir de un texto al otro. Al pasar de `max` deja de contar
 * y devuelve `max + 1`.
 */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  return distances(a, b, max)?.at(-1) ?? max + 1;
}

/** De `a` a cada comienzo de `b`: «», su primera letra, las dos primeras… Null si todos pasan de `max`. */
function distances(a: string, b: string, max: number): number[] | null {
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      let cost = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, before[j - 2]! + 1);
      row.push(cost);
    }
    if (Math.min(...row) > max) return null;
    [before, last] = [last, row];
  }
  return last;
}

/**
 * Cómo suena una palabra en español, para que dé igual escribir «odisey» u «odyssey», «jamra» o «khamrah», «sovage» o
 * «sauvage».
 */
export const soundKey = (word: string) =>
  word
    .replace(/ph/g, "f").replace(/(?<!c)h/g, "").replace(/c(?=[eiy])|z/g, "s").replace(/qu(?=[ei])|c(?!h)|q|j/g, "k")
    .replace(/e?au/g, "o").replace(/ou/g, "u").replace(/v/g, "b").replace(/y/g, "i").replace(/w/g, "u")
    .replace(/(.)\1+/gu, "$1");

/** Cambios para ir de `a` a `b`, o a su comienzo si `a` está a medio escribir. */
function wordDistance(a: string, b: string, max: number): number {
  const steps = distances(a, b, max);
  if (!steps) return Infinity;
  // Con pocas letras, el comienzo se parecería a cualquiera.
  return a.length >= 5 ? Math.min(steps.at(-1)!, Math.min(...steps) + 0.5) : steps.at(-1)!;
}

/**
 * Palabras de `vocabulary` que pueden ser la que se quiso escribir, o la que se está escribiendo. Las más cercanas,
 * empatadas y en el orden del vocabulario.
 */
export function closestWords(typed: string, vocabulary: { word: string; sound: string }[]): string[] {
  if (typed.length < 2 || /^\d+$/.test(typed)) return [];
  const sound = soundKey(typed);
  const max = typed.length >= 7 ? 2 : typed.length >= 4 ? 1 : 0;
  let best = max + 1;
  let found: string[] = [];
  for (const { word, sound: other } of vocabulary) {
    let cost = Infinity;
    // Con un solo sonido («zz») coincidiría cualquier cosa.
    if (sound.length >= 2 && other.startsWith(sound)) cost = 0;
    else if (max > 0) {
      // Casi nadie falla en la primera letra: si es otra, el resto tiene que estar casi igual.
      const sameStart = typed[0] === word[0] || sound[0] === other[0];
      const allowed = sameStart ? max : 1;
      cost = Math.min(wordDistance(typed, word, allowed), wordDistance(sound, other, allowed) + 0.25) + (sameStart ? 0 : 0.25);
    }
    if (cost > best || cost > max + 0.75) continue;
    if (cost < best) found = [];
    best = cost;
    found.push(word);
  }
  return found.slice(0, 6);
}

/** Qué parte de `needle` aparece en `haystack`, 0–1. Sirve para textos largos como una etiqueta. */
export const shareOf = (needle: Set<string>, haystack: Set<string>): number =>
  needle.size === 0 ? 0 : shared(needle, haystack) / needle.size;

/** Palabras que aparecen en cualquier frasco y no distinguen uno de otro. */
const GENERIC = new Set(
  "eau de parfum toilette cologne perfume edp edt la le el for the pour edition natural spray vaporisateur".split(" "),
);
export const isGeneric = (word: string) => GENERIC.has(word);

/** Palabras normalizadas; el apóstrofo no separa: «Bade'e» → «badee». */
export const words = (text: string) => normalize(text.replace(/['’‘´`.]/g, "")).split(" ").filter(Boolean);

/** «Yves Saint Laurent» → «ysl». */
export const initials = (name: string) => words(name).map((word) => word[0]).join("");

/** «Y Eau de Parfum» → [«y»]. Si todo es genérico, devuelve el nombre entero. */
export function distinctiveWords(name: string): string[] {
  const all = [...new Set(words(name))];
  const own = all.filter((w) => !GENERIC.has(w));
  return own.length > 0 ? own : all;
}
