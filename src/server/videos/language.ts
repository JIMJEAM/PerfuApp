import { words } from "../../core/text.ts";

const set = (list: string) => new Set(list.split(" "));
/** Palabras que delatan el idioma de un título. Faltan a propósito las que el español comparte con el portugués y las que
 * llevan los nombres de perfumes: «de», «al», «for», «with», «you». */
const SPANISH = set(
  "el los las del en con por un una es mi mis tu tus este esta estos estas que cual cuales como mejor mejores peor vale pena huele huelen hombre hombres mujer mujeres opinion probando probe compra comprar muy mas resena resenas barato duracion van son pero tiene tienen nuevo nueva nuevos nuevas hasta donde sin lo quien asi hacer dejar porque",
);
/** También aparecen en nombres («La Yuqawam», «YSL Y») y en otros idiomas: solo cuentan si nadie dijo cuál es el del video. */
const WEAK = set("la y arabe arabes");
const OTHERS = set(
  "the is are of and this that my your best worst review reviews better smells smell how why what i it um uma do da dos das com em nao voce melhor o os contratipo resenha homem mulher faz les du et est vie belle",
);

/** Un «¿» o una «ñ» no dejan dudas: valen lo que dos palabras. */
const SURE = 2;

/** Cuántas pistas de que está en español tiene un título. Ninguna en «Afnan 9PM». */
function spanishClues(title: string, countWeak: boolean): number {
  if (/[ãõç]/i.test(title)) return 0;
  if (/[¿¡ñ]/i.test(title)) return SURE;
  let score = 0;
  for (const word of words(title)) {
    if (SPANISH.has(word) || (countWeak && WEAK.has(word))) score++;
    else if (OTHERS.has(word)) score--;
  }
  return Math.max(score, 0);
}

/**
 * El idioma de un video. Muchos canales en español tienen mal puesto el idioma en YouTube, así que el título puede
 * desmentirlo, pero no por una sola palabra.
 */
export function languageOf(title: string, declared: string | null): string | null {
  const clues = spanishClues(title, declared === null);
  return clues >= SURE || (declared === null && clues > 0) ? "es" : declared;
}
