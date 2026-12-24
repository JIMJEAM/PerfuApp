import { distinctiveWords, editDistance, initials, isGeneric, shareOf, similarityOf, trigrams, withoutSizes, words } from "../../core/text.ts";
import { getCards, type PerfumeCard } from "../catalog.ts";
import { getDb, rememberCatalog } from "../db.ts";
import type { VisionGuess } from "./types.ts";

/** «9PM» y «9 pm» son el mismo nombre, y «BADE'E» y «Badee» también. El tamaño no es parte de ninguno. */
const plain = (text: string) =>
  words(withoutSizes(text)).join(" ").replace(/(?<=\d)(?=\p{L})|(?<=\p{L})(?=\d)/gu, " ");
const wordsOf = (text: string) => plain(text).split(" ").filter(Boolean);
const squash = (text: string) => plain(text).replaceAll(" ", "");

/** La concentración la dice casi cualquier frasco. */
const CONCENTRATION = /\b(?:(?:eau|extrait) (?:de )?|de )(parfum|toilette|cologne)\b/g;
/** Para saber si dos nombres son el mismo, palabra por palabra: «Khamrah Eau de Parfum 100 ml» y «Khamrah» lo son. */
const core = (text: string) =>
  plain(text).replace(CONCENTRATION, (found) => (found.startsWith("extrait") ? "extrait" : "")).replaceAll(" ", "") || squash(text);

/**
 * Lo que dice casi cualquier frasco no ayuda a distinguirlo: «Y Eau de Parfum» se compara como «Y». La casa tampoco, que
 * se compara aparte: las letras de «Lattafa» no son media palabra de «Layaan».
 */
const distinctive = (text: string, house: string) =>
  distinctiveWords(plain(text).replace(plain(house), " ")).join(" ");

/** Salvo que la casa sea parte del nombre: «Mon Guerlain» se quedaría en «Mon» y «Eilish», de Billie Eilish, en nada. */
function houseToDrop(name: string, house: string): string {
  const [n, h] = [plain(name), plain(house)];
  return h.includes(n) || (n.includes(h) && distinctive(name, house).length < 4) ? "" : house;
}

/** Con menos de esto, lo leído es casualidad. */
const MIN_READ = 0.45;
/** Un frasco algo parecido sí se enseña: la persona lo reconoce de un vistazo. */
const MIN_SCORE = 0.2;

interface Label {
  grams: Set<string>;
  /** Sin lo que comparte con otros frascos. */
  ownGrams: Set<string>;
}
interface Entry {
  id: number;
  slug: string;
  /** El nombre y, si lo tiene, el nombre en árabe. */
  names: string[];
  labels: Label[];
  /** Lo que se quita al comparar nombres: ver `houseToDrop`. */
  dropped: string;
  gender: string | null;
  houseGrams: Set<string>;
  /** La casa sin «Maison» ni «Paris», que comparten muchas. */
  brandGrams: Set<string>;
  houseInitials: string;
  /** Cómo puede escribirse el nombre completo: solo o detrás de la casa. */
  cores: Set<string>;
  /** Las palabras de la casa y del nombre, y cada dos seguidas: «Le Male» también se escribe «LeMale». */
  words: Set<string>;
  /** Todo junto, porque el lector pega y corta palabras: «YVESSAINTLAURENT», «INVICT». */
  joined: string;
}

const HOUSE_FILLER = new Set("fragrance fragrances maison paris parfum parfums perfume perfumes".split(" "));
const brandOf = (house: string) => wordsOf(house).filter((word) => !HOUSE_FILLER.has(word)).join(" ");

const ARABIC = /\p{Script=Arabic}/u;
const withPairs = (list: string[]) => list.flatMap((word, i) => (i > 0 ? [word, list[i - 1]! + word] : [word]));

const entries = () =>
  rememberCatalog("nombres", () => {
    const rows = getDb()
      .prepare("SELECT p.id, p.slug, p.name, p.name_ar, p.gender, h.name AS house FROM perfumes p JOIN houses h ON h.id = p.house_id")
      .all() as { id: number; slug: string; name: string; name_ar: string | null; gender: string | null; house: string }[];
    return rows.map(({ id, slug, name, name_ar, gender, house }): Entry => {
      const dropped = houseToDrop(name, house);
      const names = name_ar ? [name, name_ar] : [name];
      return {
        id, slug, names, dropped, gender,
        houseGrams: trigrams(plain(house)), brandGrams: trigrams(brandOf(house)), houseInitials: initials(house),
        labels: names.map((label) => ({ grams: trigrams(plain(label)), ownGrams: trigrams(distinctive(label, dropped)) })),
        cores: new Set(names.flatMap((label) => [core(label), core(`${house} ${label}`)])),
        words: new Set([house, ...names].flatMap((text) => withPairs(wordsOf(text)))),
        joined: squash(`${house} ${name} ${house}`),
      };
    });
  });

/** Lo leído, preparado una vez para compararlo con todo el catálogo. */
function reading(text: string) {
  const byHouse = new Map<string, Set<string>>();
  return {
    core: core(text),
    grams: trigrams(plain(text)),
    arabic: ARABIC.test(text),
    ownGrams(house: string) {
      const known = byHouse.get(house) ?? trigrams(distinctive(text, house));
      byHouse.set(house, known);
      return known;
    },
  };
}

/** Palabras leídas que la ficha no tiene: «Khamrah Oud» no es «Khamrah». Se perdona una letra en las largas. */
const strangers = (said: string[], entry: Entry) => said.filter((word) => !includes(entry.words, word));
const includes = (list: Set<string>, word: string) =>
  list.has(word) || (word.length >= 5 && [...list].some((other) => editDistance(word, other, 1) <= 1));

/** Lemas de una casa o de una línea, que acompañan al nombre: «Good Girl New York», «Tobacco Vanille Private Blend». */
const SLOGANS = /\b(?:new york|private blend)\b/g;
/** «Pour homme» no añade nada a un perfume masculino, pero «Euphoria for Men» no es «Euphoria». */
const FOR_WHOM: Record<string, RegExp> = {
  M: /\b(?:for|pour) (?:him|homme|lui|man|men)\b/g,
  F: /\b(?:for|pour) (?:elle|femme|her|woman|women)\b/g,
};

const withoutForWhom = (text: string, entry: Entry) => {
  const own = FOR_WHOM[entry.gender ?? ""];
  return own ? plain(text).replace(own, " ") : plain(text);
};

/** Lo que dice el nombre, sin lo que dice cualquier frasco. */
const nameWords = (name: string) => wordsOf(plain(name).replace(SLOGANS, " ")).filter((word) => !isGeneric(word) && word !== "perfumes" && word !== "parfums");

/** El nombre que da el modelo está escrito en el empaque: no lo dedujo de la forma del frasco. */
export const isPrinted = ({ name, text }: VisionGuess): boolean =>
  Boolean(name && text && (` ${plain(text)} `.includes(` ${plain(name)} `) || shareOf(trigrams(plain(name)), trigrams(plain(text))) >= 0.8));

/** Cuánto se parece la casa leída a la de cada ficha. En muchos frascos solo están las iniciales: «YSL». */
function houseLikeness(house: string): (entry: Entry) => number {
  const [brand, letters] = [brandOf(house), squash(house)];
  // De «Maison Alhambra» a veces solo se lee «Maison».
  const grams = trigrams(brand || plain(house));
  return (entry) => (letters === entry.houseInitials ? 1 : similarityOf(grams, brand ? entry.brandGrams : entry.houseGrams));
}

/** Lee en el empaque el nombre completo de un perfume que el catálogo no tiene. */
export function isUnlisted(guess: VisionGuess): boolean {
  if (!isPrinted(guess)) return false;
  const house = wordsOf(guess.house ?? "");
  // Muchas fichas no dicen que son un extracto: no se afirma que sea esa, pero tampoco que falte.
  const said = (name: string) => nameWords(name).filter((word) => word !== "extrait" && !house.includes(word));
  // A veces el modelo solo ve la marca y la repite como nombre.
  if (said(guess.name!).length === 0) return false;
  const name = reading(guess.name!);
  const whole = core(guess.name!);
  const isThis = (entry: Entry) =>
    entry.labels.some((label) => similarityOf(name.ownGrams(entry.dropped), label.ownGrams) >= MIN_READ)
    && strangers(said(withoutForWhom(guess.name!, entry)), entry).length === 0;
  return !entries().some((entry) => entry.cores.has(whole) || isThis(entry));
}

export interface VisionCandidate {
  perfume: PerfumeCard;
  /** 0–100 */
  score: number;
}

interface Read {
  score: number;
  /** Cuánto del nombre completo se lee, con las palabras genéricas incluidas. */
  whole: number;
  /** El modelo dio justo este nombre, palabra por palabra. */
  exact: boolean;
}

function compare(guess: VisionGuess, said: ReturnType<typeof reading>, house: ReturnType<typeof houseLikeness> | null, entry: Entry): Read {
  const own = said.ownGrams(entry.dropped);
  let best: Read = { score: 0, whole: 0, exact: false };
  for (const label of said.arabic ? entry.labels : entry.labels.slice(0, 1)) {
    const exact = Boolean(guess.name) && entry.cores.has(said.core);
    const name = exact ? 1 : guess.name ? similarityOf(own, label.ownGrams) : shareOf(label.ownGrams, own);
    // Con la casa y unas letras sueltas del nombre no basta.
    if (name < (guess.name ? 0.2 : 0.4)) continue;
    const read = guess.name
      ? { score: house ? name * 0.75 + house(entry) * 0.25 : name, whole: similarityOf(said.grams, label.grams), exact }
      : { score: name * 0.7 + shareOf(entry.houseGrams, said.grams) * 0.3, whole: shareOf(label.grams, said.grams), exact };
    if (read.score > best.score) best = read;
  }
  return best;
}

/**
 * Cruza lo que vio el modelo con el catálogo; así nunca devuelve un perfume inventado. Lo leído y lo parecido son pistas
 * distintas: si las dos señalan el mismo frasco, su puntuación sube por encima de la de cada una.
 */
function weigh(guesses: VisionGuess[]): (Read & { entry: Entry })[] {
  const all = entries();
  const best = new Map<Entry, Read>();
  for (const guess of guesses) {
    const text = guess.name ?? guess.text;
    if (!text) continue;
    const said = reading(text);
    const house = guess.house ? houseLikeness(guess.house) : null;
    for (const entry of all) {
      const read = compare(guess, said, house, entry);
      read.score *= guess.confidence ?? 1;
      if (read.score >= MIN_READ && read.score > (best.get(entry)?.score ?? 0)) best.set(entry, read);
    }
  }
  const looks = new Map(guesses.flatMap((g) => (g.slug ? [[g.slug, g.confidence ?? 1] as const] : [])));
  for (const entry of all) {
    const look = looks.get(entry.slug);
    if (look === undefined) continue;
    const read = best.get(entry) ?? { score: 0, whole: 0, exact: false };
    best.set(entry, { ...read, score: 1 - (1 - look) * (1 - read.score) });
  }
  // A igual puntuación, el que se llama justo así, y si no, el que se lee entero: «Dior Sauvage» no es «Eau Sauvage». Entre
  // esos, el más largo: la etiqueta «Yara Tous» también contiene «Yara».
  return [...best]
    .map(([entry, read]) => ({ ...read, entry }))
    .filter((c) => c.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score || Number(b.exact) - Number(a.exact) || b.whole - a.whole || b.entry.names[0]!.length - a.entry.names[0]!.length);
}

export function matchGuesses(guesses: VisionGuess[], limit = 5): VisionCandidate[] {
  const top = weigh(guesses).slice(0, limit);
  const cards = getCards(top.map((c) => c.entry.id));
  return top.map((c) => ({ perfume: cards.get(c.entry.id)!, score: Math.round(c.score * 100) }));
}

/** Por debajo de esto, o con otro casi igual de parecido, no se afirma nada: medido con fotos de usuarios. */
const SURE_SCORE = 0.7;
const SURE_LEAD = 0.1;
/** Con el frasco así de parecido, a la etiqueta le puede faltar una parte. */
const SAME_LOOK = 0.35;
/** Menos parecido que esto es otra casa. */
const SAME_HOUSE = 0.3;

/** «Parfum» o «Cologne» sueltos, sin «eau de», son otra versión: «Phantom Parfum» no es «Phantom». */
const version = (text: string) => new Set(plain(text).replace(CONCENTRATION, " ").match(/\b(?:parfum|cologne)\b/g));
const concentration = (text: string) => new Set([...plain(text).matchAll(CONCENTRATION)].map((found) => found[1]));

/** Además del nombre, lo que se imprime en cualquier empaque. */
const PACKAGING = new Set(
  "alcohol christian collection contents denat dubai emirates fragrance france industries italia italy london made paris parfums perfumes product produit since spain sterling unisex".split(" "),
);
/** Versiones de nombre corto que el catálogo aún no tiene: «Y Live», «Euphoria Deep». */
const SHORT_VERSIONS = new Set("cuir deep lime live mint".split(" "));

/** ¿Lo leído nombra algo que la ficha no tiene? «Asad Bourbon» no es «Asad», ni «Aventus Cologne» es «Aventus». */
function saysMore(text: string, house: string, entry: Entry): boolean {
  const name = entry.names[0]!;
  if (!version(text).isSubsetOf(version(name))) return true;
  const [read, own] = [concentration(text), concentration(name)];
  if (own.size > 0 && read.size > 0 && own.isDisjointFrom(read)) return true;
  const known = nameVocabulary();
  const brand = new Set(wordsOf(house));
  const telling = wordsOf(plain(text).replace(SLOGANS, " ")).filter(
    (word) =>
      /^[a-z\d]*[a-z][a-z\d]*$/.test(word) && !isGeneric(word) && !PACKAGING.has(word) && !brand.has(word)
      // Las cortas solo cuentan si son de algún nombre: el lector ve letras sueltas donde no las hay.
      && (word.length >= 5 ? !entry.joined.includes(word) : word.length > 2 && (known.has(word) || SHORT_VERSIONS.has(word))),
  );
  return strangers(telling, entry).length > 0;
}

/** ¿A lo leído le falta algo del nombre? «Scandal» no es «Scandal Pour Homme», ni «Oud» es «Natural Oud». */
function saysLess(text: string, entry: Entry): boolean {
  if (!version(entry.names[0]!).isSubsetOf(version(text))) return true;
  const said = new Set(wordsOf(text));
  const joined = squash(text);
  return !entry.names.some((name) => {
    const own = wordsOf(name).filter((word) => !isGeneric(word) || word === "natural" || word === "edition");
    if (own.length > 0 && own.every((word) => includes(said, word))) return true;
    // El lector a veces pega las palabras. Con pocas letras, aparecería en cualquier texto.
    return squash(name).length >= 5 && joined.includes(squash(name));
  });
}

const nameVocabulary = () => rememberCatalog("palabras de nombres", () => new Set(entries().flatMap((entry) => [...entry.words])));

/** ¿El primero es ese, sin duda razonable? */
export function isSure(guesses: VisionGuess[]): boolean {
  const [first, second] = weigh(guesses);
  if (!first || first.score < SURE_SCORE || guesses.some(isUnlisted)) return false;
  // «Club de Nuit Intense» se parece mucho a «Club de Nuit Intense Man», pero el nombre leído es solo uno de los dos.
  if (second && first.score - second.score < SURE_LEAD && !(first.exact && !second.exact)) return false;
  const { entry } = first;
  // El nombre que da un modelo tiene que ser el de la ficha: ni una palabra más ni una menos.
  const named = guesses.filter((g) => g.name);
  if (named.length > 0)
    return named.some(({ house = "", name, text = "" }) => {
      const said = `${house} ${name} ${text}`;
      // Con solo la etiqueta no se perdona: «For Her», de Narciso Rodriguez, es el nombre y no para quién es.
      const extra = withoutForWhom(said, entry);
      return (!house || houseLikeness(house)(entry) >= SAME_HOUSE) && !saysMore(extra, house, entry) && !saysLess(said, entry);
    });
  const label = guesses.map((g) => g.text ?? "").join(" ").trim();
  if (!label) return true;
  const look = guesses.find((g) => g.slug === entry.slug)?.confidence ?? 0;
  return !saysMore(label, "", entry) && (look >= SAME_LOOK || !saysLess(label, entry));
}
