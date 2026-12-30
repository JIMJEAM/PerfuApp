import { readFileSync } from "node:fs";
import { BRAND_GENDERS, BRAND_NAMES, BRAND_NOTES, LONE_NOTES, NOT_A_PERFUME, type BrandStore } from "../../data/brands.ts";
import { NOTES } from "../../data/notes.ts";
import { ARAB_HOUSES } from "../../data/perfumes.ts";
import { editDistance, normalize, slugify } from "../core/text.ts";
import type { Gender, Layer } from "../core/types.ts";
import { perfumeSlug, type PerfumeInput } from "./ingest.ts";

/** Un producto tal como lo publica la tienda, sin importar con qué programa esté hecha. */
export interface StoreProduct {
  title: string;
  type: string;
  tags: string[];
  html: string;
  images: string[];
  url: string;
}

/** Una línea de `data/brand-perfumes.json`. */
export interface BrandPerfume {
  house: string;
  name: string;
  concentration?: string;
  gender?: Gender;
  /** Slugs de `notes.ts` separados por espacios. Vacías si la marca no dice las notas. */
  top: string;
  heart: string;
  base: string;
  /** La página de la marca, que la ficha cita. */
  source: string;
  /** Fotos de la marca; la primera es la que se ve en la app, salvo que `photos.json` traiga otra. */
  images: string[];
}

/** `told`: salen de una frase y no de una lista. */
export type Notes = Record<Layer, string[]> & { told: boolean };
type Read = BrandPerfume & { told?: boolean };

const ENTITIES: Record<string, string> = { amp: "&", nbsp: " ", rsquo: "'", lsquo: "'", ndash: "–", mdash: "—", quot: '"', eacute: "é", egrave: "è" };

/** El texto de una descripción en HTML, con un salto de línea donde la página lo tenía. */
export function plainText(html: string): string {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|li|div|h\d|tr|td|strong|b)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&([a-z]+);/gi, (_, name: string) => ENTITIES[name.toLowerCase()] ?? " ")
    .replace(/[\u00a0\t ]+/g, " ")
    .replace(/[‘’]/g, "'")
    .replace(/ ?\n\s*/g, "\n")
    .trim();
}

/** Sin plurales ingleses, para que «Tonka Beans» y «Red Berries» sean la misma nota que en singular. */
const singular = (word: string) =>
  word.endsWith("ies") && word.length > 4 ? `${word.slice(0, -3)}y` : word.endsWith("s") && !word.endsWith("ss") && word.length > 3 ? word.slice(0, -1) : word;
const stems = (text: string) => normalize(text.replace(/[™®'’]/g, "")).split(" ").filter(Boolean).map(singular);

const phrases = new Map<string, string>();
for (const [slug, [, english]] of Object.entries(NOTES)) phrases.set(stems(english).join(" "), slug);
for (const [phrase, slug] of Object.entries(BRAND_NOTES)) phrases.set(stems(phrase).join(" "), slug);
const lone = new Map(Object.entries(LONE_NOTES).map(([phrase, slug]) => [stems(phrase).join(" "), slug]));
const longest = Math.max(...[...phrases.keys()].map((p) => p.split(" ").length));

/** Lo que acompaña a una nota sin nombrar otra. Solo sirve para no avisar de más al importar. */
const FILLER = new Set(
  stems(
    `a an the of and with note notes accord accords absolute essence oil extract zest peel root roots leaf leaves blend touch hint fresh juicy sweet warm soft white black
     red green golden pink blue dark light rich deep creamy smooth smoky sparkling crisp bright delicate velvety precious noble pure natural wild silky roasted sicilian italian calabrian
     bulgarian turkish damask damascus taif may madagascar bourbon indian indonesian haitian egyptian moroccan tunisian french tuscan virginia atlas texas australian cambodian
     siam somali ceylon brazilian nigerian chinese amalfi sorrento florida heart top base middle floral woody spicy musky ambery sensual elegant luxurious vegan sambac grandiflorum
     concrete infusion powder dry liquid flower blossom petal petals bud buds resinous aromatic burst opening`,
  ),
);

/**
 * Las notas que nombra un trozo de texto. Lo que no se reconoce va a `unknown`, para completar el diccionario; con `strict`,
 * también si solo sobra una palabra.
 */
export function notesIn(
  text: string, { list, strict = false, unknown }: { list: boolean; strict?: boolean; unknown?: (item: string) => void },
): string[] {
  const found: string[] = [];
  for (const item of text.split(/[,;.•|/+&–—\n()]|\s-\s|\band\b|\bwith\b/i)) {
    const said = stems(item);
    if (said.length === 0) continue;
    const whole = list ? lone.get(said.join(" ")) : undefined;
    if (whole) {
      found.push(whole);
      continue;
    }
    const before = found.length;
    const left: string[] = [];
    for (let i = 0; i < said.length; ) {
      let size = Math.min(longest, said.length - i);
      while (size > 0 && !phrases.has(said.slice(i, i + size).join(" "))) size--;
      if (size > 0) found.push(phrases.get(said.slice(i, i + size).join(" "))!);
      else left.push(said[i]!);
      i += size || 1;
    }
    const strange = left.some((w) => !FILLER.has(w));
    // Una errata en una lista («Pathouli»), no en una frase, donde cualquier palabra podría parecerse a algo.
    if (list && found.length === before) {
      const typed = said.join(" ");
      const near = typed.length >= 6 ? [...phrases.keys()].find((p) => editDistance(p, typed, 1) <= 1) : undefined;
      if (near) found.push(phrases.get(near)!);
      else if (strange) unknown?.(typed);
    } else if (strict && strange) unknown?.(said.join(" "));
  }
  return [...new Set(found)];
}

const LABELS = { top: "top|opening|head", heart: "heart|middle|mid", base: "base|bottom|dry ?down" };
const label = (layer: Layer) => `(?:${LABELS[layer]})(?:\\s*notes?)?\\s*(?:[:\\-–—]|\\n)\\s*`;
const LISTED = new RegExp(`${label("top")}([\\s\\S]{3,260}?)\\s*${label("heart")}([\\s\\S]{3,300}?)\\s*${label("base")}([\\s\\S]{3,400})`, "i");

/** Tres renglones de notas sin decir qué capa es cada uno, siempre en orden. */
const UNLABELED = /notes detail\s*:?\s*\n([^\n:]{3,200},[^\n:]{3,200})\n([^\n:]{3,300})\n([^\n:]{3,300})/i;

/** «A citrus-spicy glow» o «sun-kissed» no nombran notas. */
const COMPOUND = /\b\p{L}+[-‑](spicy|woody|floral|fruity|sweet|fresh|musky|amber|ambery|gourmand|aromatic|powdery|green|citrus|leaning|like|kissed|inspired)\b/giu;
/** Donde la frase deja de nombrar notas y cuenta qué sensación dan: «…, adding warmth and spice». */
const EFFECT = /,?\s(?:adding|bringing|creating|delivering|evoking|giving|leaving|lending|making|offering|providing|raising|setting|wrapping|that|which|while|to create|for an? \p{L}+)\s/iu;
/** Cuando una capa se cuenta en más letras que estas, el texto ya habla de otras cosas y no se puede repartir bien. */
const TOLD_MAX = 260;

/** «Opening with lemon, the heart reveals ginger, resting on a base of amber.» */
function told(text: string): [string, string, string] | null {
  const start = text.search(/\b(open(s|ing)?|begins? with|(at the )?top( notes?)?|bursts?)\b/i);
  if (start < 0) return null;
  const rest = text.slice(start).replace(/\n/g, " ").replace(COMPOUND, " ");
  const base = rest.search(/\b(base|dry[ -‑]?down|settles?|foundation|rests?|resting)\b/i);
  if (base < 0) return null;
  const heart = rest.slice(0, base).search(/\b(heart|middle|core|moves? into|builds? into|leads? into|unfolds?|reveals?|evolves?|develops?|then)\b/i);
  if (heart < 0) return null;
  // De cada capa vale la frase que la nombra: las que siguen suelen hablar de cuándo usarlo.
  const parts = [rest.slice(0, heart), rest.slice(heart, base), rest.slice(base)].map((part) => {
    const sentence = part.split(/[.!](?:\s|$)/)[0]!;
    const naming = sentence.split(EFFECT)[0]!;
    return notesIn(naming, { list: false }).length > 0 ? naming : sentence;
  }) as [string, string, string];
  return parts.every((part) => part.length <= TOLD_MAX) ? parts : null;
}

/** La base no tiene un rótulo detrás que la cierre: sigue mientras las líneas sean notas y nada más. */
function baseLines(text: string): string {
  const [first = "", ...others] = text.split("\n");
  const kept = [first];
  for (const line of others) {
    let clean = line.split(/\s+/).length <= 7;
    if (clean && notesIn(line, { list: true, unknown: () => (clean = false) }).length === 0) clean = false;
    if (!clean) break;
    kept.push(line);
  }
  return kept.join(", ");
}

/** Las notas de una descripción, si las dice en una lista o contándolas en orden. Null si no trae al menos dos capas. */
export function readNotes(html: string, unknown?: (item: string) => void): Notes | null {
  const text = plainText(html);
  const listed = LISTED.exec(text) ?? UNLABELED.exec(text);
  const parts = listed ? [listed[1]!, listed[2]!, baseLines(listed[3]!)] : told(text);
  if (!parts) return null;
  const [top, heart, base] = parts.map((part) => notesIn(part, listed ? { list: true, unknown } : { list: false })) as [string[], string[], string[]];
  const layers = [top, heart, base].filter((layer) => layer.length > 0).length;
  return layers >= (listed ? 2 : 3) && top.length + heart.length + base.length >= 4 ? { top, heart, base, told: !listed } : null;
}

const SMALL = new Set("of the for de la le les du des di and et on in by a".split(" "));
const capitalize = (word: string, first: boolean) => {
  const low = word.toLowerCase();
  if (!first && SMALL.has(low)) return low;
  // Los romanos y las siglas quedan como están; «iPhone» no existe entre perfumes.
  if (/^(x{0,2}(ix|iv|v?i{0,3})|pm|am|shk)$/i.test(word) || (word !== word.toUpperCase() && word !== low)) return /[a-z]/.test(word) && /^[ivx]+$|^(pm|am|shk)$/i.test(word) ? word.toUpperCase() : word;
  return low.replace(/^(\P{L}*)(\p{L})/u, (_, sign: string, letter: string) => sign + letter.toUpperCase()).replace(/^([DL]')(\p{L})/u, (_, d: string, letter: string) => d + letter.toUpperCase());
};

/** El nombre del perfume sin lo que la tienda le añade: la casa, la concentración, los mililitros y para quién es. */
export function readTitle(title: string, house: string): { name: string; concentration?: string } {
  let name = title
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, "&").replace(/[‘’`]/g, "'").replace(/[–—‑]/g, "-");
  const said = name;
  const concentration = /extrait/i.test(said) ? "Extrait" : /\bedt\b|eau de toilette/i.test(said) ? "EDT" : /\bedp\b|eau de parfum/i.test(said) ? "EDP" : undefined;
  name = name
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s[-|]\s*(perfumes?|fragrances?|for|unisex|elegant|bold|luxury|john|trial|dz4|eau)\b.*$/i, " ")
    .replace(/\b(eau de (parfum|toilette)|e\.?d\.?p\.?|edt)\b/gi, " ")
    .replace(/\bextrait de parfum\b/gi, " Extrait ")
    .replace(/\b\d+(\.\d+)?\s*(ml|fl\.? ?oz|oz)\b\.?/gi, " ")
    .replace(/\b(perfumes?|fragrances?|sprays?)?\s*for (men|women|him and her)( ?(&|and) ?(men|women))?\s*$/i, " ")
    .replace(/\b(limited edition|unisex)\b/gi, " ")
    .replace(/[\s,-]+(gourmand|dessert|cafe|mountain|special|rainbow|the red|tropical) (edition|collection)\s*$/i, " ")
    .replace(/^(.*\S)\s*,\s*(north stag)\s*$/i, "$2 $1")
    .replace(/\s+,\s*/g, " ")
    .replace(/\s\d{4,6}\s*$|\s\d\.\d( spr)?\s*$/i, " ");
  const owner = house.replace(/ /g, "\\s+");
  name = name
    .replace(new RegExp(`^\\s*${owner}(\\s+perfumes?)?\\s+(?=\\S)`, "i"), "")
    .replace(new RegExp(`(?<!\\bof)\\s+(by\\s+|-\\s*)?${owner}\\s*$`, "i"), "")
    .replace(/\s+/g, " ")
    .replace(/^[\s,.-]+|[\s,.-]+$/g, "");
  // «Oros Donna Woman» ya lo decía con «Donna».
  if (/\b(homme|femme|donna|uomo|ummo|men|women)\b.*\s(m[ae]n|wom[ae]n)$/i.test(name)) name = name.replace(/\s\S+$/, "");
  name = name.replace(/\b(wo)?men$/i, (_, w?: string) => (w ? "Woman" : "Man"));
  name = name.split(" ").map((w, i) => capitalize(w, i === 0)).join(" ");
  return { name, ...(concentration && { concentration }) };
}

/** Para quién es, según el nombre o, si no lo dice, según las etiquetas de la tienda. */
export function readGender(product: Pick<StoreProduct, "title" | "type" | "tags">): Gender | undefined {
  const test = (text: string): Gender | undefined => {
    const f = /\b(wom[ae]n'?s?|her|femme|female|lad(y|ies)|donna)\b/i.test(text);
    const m = /\b(m[ae]n'?s?|him|homme|male|uomo)\b/i.test(text);
    if (/\bunisex\b/i.test(text) || (f && m)) return "U";
    return f ? "F" : m ? "M" : undefined;
  };
  const tags = product.tags.filter((tag) => !/mist|deo|roll|oil|gift|day/i.test(tag)).join(" · ");
  return test(product.title) ?? test(product.type) ?? test(tags);
}

const list = (notes: string) => notes.split(" ").filter(Boolean);

/** Un perfume de `brand-perfumes.json` en el formato de la app. */
export const brandInput = (p: BrandPerfume): PerfumeInput => ({
  house: p.house,
  country: ARAB_HOUSES[p.house],
  isArab: true,
  name: p.name,
  concentration: p.concentration,
  gender: p.gender,
  notes: { top: list(p.top), heart: list(p.heart), base: list(p.base) },
  seasons: [],
  verified: Boolean(p.top || p.heart || p.base),
  source: p.source,
});

export const loadBrands = () => JSON.parse(readFileSync(new URL("../../data/brand-perfumes.json", import.meta.url), "utf8")) as BrandPerfume[];

/** Los perfumes sueltos de una tienda, con sus notas ya traducidas. */
export function readStore(store: BrandStore, products: StoreProduct[], unknown?: (item: string) => void): Read[] {
  const perfumes: Read[] = [];
  for (const product of products) {
    // Hay tiendas que titulan igual el perfume y su desodorante, y lo aclaran en el primer renglón.
    const kind = plainText(product.html).split("\n")[0]!.slice(0, 60);
    if (NOT_A_PERFUME.test(product.title) || /\b(deodorant|body (spray|mist)|lotion|roll.on)\b/i.test(kind)) continue;
    if (store.types && !store.types.includes(product.type)) continue;
    const read = readTitle(product.title, store.house);
    if (!slugify(read.name) || product.images.length === 0) continue;
    const notes = readNotes(product.html, unknown);
    const gender = readGender(product);
    perfumes.push({
      house: store.house, name: read.name, ...(read.concentration && { concentration: read.concentration }), ...(gender && { gender }),
      top: notes?.top.join(" ") ?? "", heart: notes?.heart.join(" ") ?? "", base: notes?.base.join(" ") ?? "",
      source: product.url, images: product.images.slice(0, 4), ...(notes && { told: notes.told }),
    });
  }
  return perfumes;
}

const composition = (p: BrandPerfume) => [p.top, p.heart, p.base].join(" | ");
const NO_NOTES = " |  | ";
/** Una lista escrita vale más que una descripción, y una descripción más que nada. */
const trust = (p: Read) => (composition(p) === NO_NOTES ? 0 : p.told ? 1 : 2);

/**
 * Hay tiendas que pegan la misma descripción en varios perfumes: si dos nombres distintos de una casa cuentan exactamente
 * las mismas notas, no se sabe de cuál son y se quedan sin ellas. Una variante («Spectra» y «Spectra Blue Edition») sí puede compartirlas.
 */
function dropRepeated(perfumes: Read[]): Read[] {
  const key = (p: Read) => `${p.house} | ${composition(p)}`;
  const names = new Map<string, string[]>();
  for (const p of perfumes) names.set(key(p), [...(names.get(key(p)) ?? []), p.name]);
  const sameLine = (a: string, b: string) => `${a} `.startsWith(`${b} `) || `${b} `.startsWith(`${a} `);
  return perfumes.map((p) => (names.get(key(p))!.every((name) => sameLine(name, p.name)) ? p : { ...p, top: "", heart: "", base: "" }));
}

const FOR_WHOM = /\s(for )?(her|him|man|woman|pour homme|pour femme)$/i;

/**
 * Quita el «Man» o el «Pour Homme» del final cuando no distingue de nada: las tiendas lo ponen o no según el día.
 * Se queda si la misma línea tiene uno de hombre y otro de mujer.
 */
function dropForWhom(perfumes: Read[]): Read[] {
  const key = (p: Read) => perfumeSlug(p.house, p.name.replace(FOR_WHOM, ""));
  const audiences = new Map<string, Set<boolean>>();
  for (const p of perfumes) {
    const suffix = FOR_WHOM.exec(p.name)?.[2];
    if (suffix) audiences.set(key(p), (audiences.get(key(p)) ?? new Set()).add(/her|wom|femme/i.test(suffix)));
  }
  return perfumes.map((p) => (audiences.get(key(p))?.size === 1 ? { ...p, name: p.name.replace(FOR_WHOM, "") } : p));
}

/** Pone el nombre con el que se conoce y quita lo que `BRAND_NAMES` descarta. */
const rename = (p: Read): Read[] => {
  const known = BRAND_NAMES[perfumeSlug(p.house, p.name)];
  if (known === null) return [];
  const name = known ?? p.name;
  const gender = BRAND_GENDERS[perfumeSlug(p.house, name)] ?? p.gender;
  return [{ ...p, name, ...(gender && { gender }) }];
};

/** Une lo que dicen varias tiendas de la misma casa: un perfume por nombre, con las primeras notas que alguna diga. */
export function mergeBrands(lists: Read[][]): BrandPerfume[] {
  const merged = new Map<string, Read>();
  for (const next of dropForWhom(lists.flat()).flatMap(rename)) {
    const slug = perfumeSlug(next.house, next.name);
    const known = merged.get(slug);
    if (!known) {
      merged.set(slug, next);
      continue;
    }
    // Las notas y la página que las dice van juntas; lo demás lo pone la primera tienda.
    const { top, heart, base, source, told } = trust(next) > trust(known) ? next : known;
    const gender = known.gender ?? next.gender;
    const concentration = known.concentration ?? next.concentration;
    merged.set(slug, {
      ...known, top, heart, base, source, ...(told !== undefined && { told }), ...(gender && { gender }), ...(concentration && { concentration }),
      images: [...new Set([...known.images, ...next.images])].slice(0, 5),
    });
  }
  return dropRepeated([...merged.values()]).map(({ told: _, ...p }) => p).sort((a, b) => a.house.localeCompare(b.house) || a.name.localeCompare(b.name));
}
