"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { slugify } from "../../../core/text.ts";
import { CONCENTRATIONS } from "../../../core/types.ts";
import { removeAdded, saveAdded, type Twin } from "../../../server/added.ts";
import { isModerator } from "../../../server/auth.ts";
import { readTypedNotes } from "../../../server/typed-notes.ts";
import { lookAtAdded } from "../../../server/vision/added.ts";
import type { FormState } from "../../actions.ts";
import { currentUser } from "../../session.ts";

export interface PerfumeFormState extends FormState {
  /** El del catálogo que ya se llama así, o casi. */
  twin?: Twin;
}

const words = (missing: string) =>
  z.string().transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().max(80, "La casa y el nombre admiten hasta 80 letras."))
    .refine((s) => slugify(s) !== "", missing)
    // De aquí sale la dirección de la ficha.
    .refine((s) => /^[a-z0-9-]*$/.test(slugify(s)), "Escribe la casa y el nombre con letras comunes: «Coeur», no «Cœur».");
/** Solo direcciones públicas: el servidor también abre la de la foto. */
const link = (what: string) => {
  const error = `${what}: pega la dirección completa, la que empieza con https://.`;
  return z.string().trim().max(2000, `${what}: la dirección es demasiado larga.`).regex(/^https:\/\//i, error)
    .pipe(z.url({ protocol: /^https$/, hostname: z.regexes.domain, error }));
};
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((s) => (s === "" ? undefined : s), schema.optional());
const notes = z.string().max(1000, "Hay demasiadas notas en una casilla.").transform(readTypedNotes);
const lastYear = () => new Date().getFullYear() + 1;

const perfumeSchema = z.object({
  house: words("Escribe la casa."),
  name: words("Escribe el nombre del perfume."),
  gender: optional(z.enum(["M", "F", "U"])),
  concentration: optional(z.enum(CONCENTRATIONS)),
  year: optional(z.coerce.number().int().min(1700).refine((year) => year <= lastYear())),
  top: notes, heart: notes, base: notes,
  source: link("Página del perfume"),
  photo: optional(link("Foto")),
  photoPage: optional(link("Página de la foto")),
  origin: optional(z.enum(["arabe", "otros"])),
  country: z.string().trim().max(60, "El país admite hasta 60 letras."),
  pairId: optional(z.coerce.number().int()),
  pairUrl: optional(link("Página que los compara")),
});

/** Sin mensaje propio solo quedan el año y lo que se elige de una lista. */
const problem = ({ issues: [issue] }: z.ZodError) => (issue!.path[0] === "year" ? "Revisa el año." : issue!.message);

const PROBLEMS = {
  casa: "Di si la casa es árabe o de originales.",
  par: "Solo se compara un perfume árabe con un original. Elige otro perfume.",
  borrado: "Este perfume ya no está entre los agregados. Puede que se borrara o cambiara de nombre en otra ventana.",
};

export async function savePerfume(slug: string | null, _prev: PerfumeFormState, form: FormData): Promise<PerfumeFormState> {
  if (!isModerator(await currentUser())) return { error: "Tu cuenta no modera." };
  const parsed = perfumeSchema.safeParse(
    Object.fromEntries(Object.keys(perfumeSchema.shape).map((key) => [key, String(form.get(key) ?? "")])),
  );
  if (!parsed.success) return { error: problem(parsed.error) };
  const { top, heart, base, photo, photoPage, origin, country, pairId, pairUrl, ...perfume } = parsed.data;
  const unknown = [top, heart, base].flatMap((layer) => layer.unknown);
  if (unknown.length > 0) {
    const listed = unknown.map((n) => `«${n.text}»${n.closest ? ` (¿${n.closest}?)` : ""}`).join(", ");
    return { error: unknown.length === 1 ? `No conozco la nota ${listed}. Escríbela de otra forma o quítala.` : `No conozco estas notas: ${listed}. Escríbelas de otra forma o quítalas.` };
  }
  if (pairId !== undefined && !pairUrl) return { error: "Pega el enlace de la página o el video que dice que se parecen." };
  if (pairId === undefined && pairUrl) return { error: "Elige el perfume al que se parece." };

  const saved = saveAdded(
    { ...perfume, notes: { top: top.notes, heart: heart.notes, base: base.notes }, photo: photo ? { url: photo, page: photoPage ?? perfume.source } : undefined },
    {
      slug,
      about: origin && { isArab: origin === "arabe", country: country || null },
      pair: pairId !== undefined && pairUrl ? { id: pairId, url: pairUrl } : null,
      different: form.get("different") === "on",
    },
  );
  if ("problem" in saved) return { error: PROBLEMS[saved.problem] };
  if ("twin" in saved) {
    const { twin } = saved;
    return { twin, error: twin.same ? `«${twin.name}» ya está en el catálogo.` : `Se llama casi igual que «${twin.name}», que ya está en el catálogo.` };
  }
  after(() => lookAtAdded());
  revalidatePath("/", "layout");
  redirect(`/perfumes/${saved.slug}`);
}

export async function removePerfume(slug: string): Promise<void> {
  if (isModerator(await currentUser())) {
    removeAdded(slug);
    revalidatePath("/", "layout");
  }
  redirect("/moderacion/perfumes");
}
