import { ALIASES, WHOLE_NAME } from "../../../data/aliases.ts";
import { distinctiveWords, slugify, words } from "../../core/text.ts";

/** «9pm», «9 PM» y «#9pmAfnan» quedan igual: letras y números van por separado. */
const splitDigits = (text: string) => text.replace(/(\d)(?=\p{L})|(\p{L})(?=\d)/gu, "$& ");
const known = new Map<string, string[]>();
/** Se guardan: cada título se compara con los nombres de todo el catálogo, que son siempre los mismos. */
function titleWords(text: string): string[] {
  let found = known.get(text);
  if (!found) {
    if (known.size > 10_000) known.clear();
    known.set(text, (found = words(splitDigits(text))));
  }
  return found;
}
const CONCENTRATION = new Set(["edp", "edt", "eau"]);
/** «Memo Paris» se reconoce por «Memo»: «Paris» también es de Paris Corner, y «Roma» de Born in Roma. */
const CITIES = new Set(["paris", "roma"]);
const lastWord = (owner: string[]) => owner.findLast((w) => !CITIES.has(w)) ?? owner.at(-1)!;

/**
 * ¿Aparece `target` (sin espacios) empezando donde empieza una palabra? Admite el nombre partido («L Aventure»)
 * y pegado a algo más en un hashtag («#liquidbrunreview»), pero no a media palabra: «play tonight» no es «Layton».
 */
function startsAtWord(said: string[], target: string): boolean {
  return said.some((_, start) => {
    let run = "";
    for (let i = start; i < said.length && run.length < target.length; i++) run += said[i];
    return run === target || (target.length >= 6 && run.startsWith(target));
  });
}

/** «Y» también es una conjunción: cuenta como perfume solo si la casa o la concentración lo aclaran. */
function mentionsShortName(title: string, house: string, name: string): boolean {
  const raw = title.normalize("NFD").replace(/[\p{M}'’.]/gu, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const said = raw.map((w) => w.toLowerCase());
  const owner = words(house);
  const ownerNames = [lastWord(owner), owner.map((w) => w[0]).join("")];
  const houseNamed = said.some((w) => ownerNames.includes(w));
  const shouting = title === title.toUpperCase();
  const isHouse = (at: number) => said[at] === ownerNames[1] || owner.every((w, k) => said[at + k] === w);
  return said.some((word, i) => {
    if (word !== name) return false;
    const afterHouse = i > 0 && (ownerNames.includes(said[i - 1]!) || owner.every((w, k) => said[i - owner.length + k] === w));
    const beforeConcentration = CONCENTRATION.has(said[i + 1] ?? "");
    if (afterHouse && beforeConcentration) return true;
    if (raw[i] !== name.toUpperCase()) return false;
    // «Perfume Y de YSL»
    if (said[i + 1] === "de" && isHouse(i + 2) && (!shouting || i === 0)) return true;
    // En un título todo en mayúsculas, «YSL Y DIOR» vuelve a ser una conjunción.
    return (houseNamed && beforeConcentration) || (afterHouse && (!shouting || i === said.length - 1));
  });
}

/** ¿El título nombra la casa? También dentro de una etiqueta o usuario: «@afnanperfumes». */
export function mentionsHouse(title: string, house: string): boolean {
  const owner = words(house);
  const last = lastWord(owner);
  const initials = owner.map((w) => w[0]).join("");
  return titleWords(title).some((w) => w.includes(last) || (owner.length > 1 && w === initials));
}

function mentionsName(title: string, house: string, name: string): boolean {
  const own = distinctiveWords(splitDigits(name));
  const compact = own.join("");
  if (compact.length < 3) return mentionsShortName(title, house, compact);
  const said = titleWords(title);
  const full = titleWords(name).join("");
  const owner = titleWords(house);
  // Con la casa delante, como en «#lattafakhamrah».
  if ([full, owner.join("") + full, owner.at(-1)! + full].some((t) => t.length >= 5 && startsAtWord(said, t))) return true;
  // Dos palabras cortas tienen que ir seguidas: un «9» y un «pm» sueltos no son «9pm», ni «good vibes for a girl» es «Good Girl».
  if (own.length === 2 && own.every((w) => w.length < 6)) return startsAtWord(said, compact);
  return own.every((w) => said.some((s) => s === w || (w.length >= 6 && s.startsWith(w))));
}

/** ¿Está el nombre entero y seguido en el título? */
export const mentionsWholeName = (title: string, name: string) => startsAtWord(titleWords(title), titleWords(name).join(""));

/** El título sin los nombres dados, escritos con espacios o pegados en una etiqueta. */
export function withoutNames(title: string, names: string[]): string {
  let left = ` ${titleWords(title).join(" ")} `;
  for (const name of names.map(titleWords)) left = left.replaceAll(` ${name.join(" ")} `, " · ").replaceAll(name.join(""), " · ");
  return left;
}

/**
 * ¿El título de un video habla de este perfume? Exige todas las palabras propias del nombre o de un apodo conocido,
 * así que «Amber Oud Gold» no cuela a «Amber Oud Ruby». Una variante sí cuenta para el original: «Sauvage Elixir»
 * habla de «Sauvage».
 */
export function mentionsPerfume(title: string, { house, name }: { house: string; name: string }): boolean {
  const slug = slugify(`${house} ${name}`);
  const alias = ALIASES[slug];
  if (alias?.written && !alias.written.test(title.normalize("NFC"))) return false;
  if (alias?.without) title = withoutNames(title, alias.without);
  const said = titleWords(title);
  // Si nombra a otro de la línea, este solo cuenta cuando aparece entero: «Hawas for Him vs Hawas for Her».
  if (WHOLE_NAME.has(slug) || alias?.except?.some((w) => said.includes(w))) return mentionsWholeName(title, name);
  return [name, ...(alias?.names ?? [])].some((n) => mentionsName(title, house, n));
}
