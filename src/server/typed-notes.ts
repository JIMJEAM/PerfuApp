import { ALSO_CALLED, NOTES } from "../../data/notes.ts";
import { normalize, textSimilarity } from "../core/text.ts";
import { notesIn } from "./brands.ts";

/** Nombre de cada nota, en los dos idiomas → su slug. Si uno se repite, manda el que va después. */
const names = new Map([
  ...Object.entries(ALSO_CALLED),
  ...Object.entries(NOTES).map(([slug, [, english]]) => [normalize(english), slug] as const),
  ...Object.entries(NOTES).map(([slug, [spanish]]) => [normalize(spanish), slug] as const),
]);

const named = (text: string) => {
  const name = normalize(text);
  return names.get(name) ?? names.get(name.replace(/s$/, "")) ?? names.get(name.replace(/es$/, ""));
};

/** La nota conocida que más se le parece: «vainilla de Madagascar» → «Vainilla». */
function closest(text: string): string | null {
  const typed = `${normalize(text)} `;
  let best: { slug: string; score: number } | undefined;
  for (const [name, slug] of names) {
    const score = typed.startsWith(`${name} `) ? 1 + name.length : textSimilarity(typed, name);
    if (score >= 0.4 && score > (best?.score ?? 0)) best = { slug, score };
  }
  return best ? NOTES[best.slug]![0] : null;
}

/** Lo que alguien escribe o pega en una casilla, en español o en inglés, con comas o en renglones. */
export function readTypedNotes(text: string): { notes: string[]; unknown: { text: string; closest: string | null }[] } {
  const notes = new Set<string>();
  const unknown: { text: string; closest: string | null }[] = [];
  // «Salida: bergamota, limón» también vale.
  for (const item of text.replace(/^[^:,;\n]{1,30}:/, "").split(/[,;\n•·|/&+]|\.(?:\s|$)|\s[-–—]\s|\s(?:y|e|con|and|with)\s/i)) {
    if (!normalize(item)) continue;
    // Otra capa en la misma casilla: «Corazón: rosa».
    if (item.includes(":")) {
      unknown.push({ text: item.trim(), closest: null });
      continue;
    }
    const slug = named(item);
    let clear = true;
    // Como lo escriben las marcas en inglés: «Madagascar Vanilla», «Tangerine». Si sobra algo, puede ser otra nota.
    const found = slug ? [slug] : notesIn(item, { list: true, strict: true, unknown: () => (clear = false) });
    if (clear && found.length > 0) for (const note of found) notes.add(note);
    else unknown.push({ text: item.trim(), closest: closest(item) });
  }
  return { notes: [...notes], unknown };
}

export const noteNames = (slugs: string[]) => slugs.flatMap((slug) => NOTES[slug]?.[0] ?? []).join(", ");

export const allNoteNames = () => Object.values(NOTES).map(([spanish]) => spanish).sort((a, b) => a.localeCompare(b, "es"));
