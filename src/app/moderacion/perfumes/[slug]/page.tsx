import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PerfumeForm } from "@/components/perfume-form.tsx";
import { getAdded, listHouses } from "@/server/added.ts";
import { allNoteNames, noteNames } from "@/server/typed-notes.ts";
import { onlyModerators } from "../../../session.ts";
import { removePerfume, savePerfume } from "../actions.ts";

export const metadata: Metadata = { title: "Corregir perfume", robots: { index: false } };

export default async function EditPerfume({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await onlyModerators(`/moderacion/perfumes/${slug}`);
  const added = getAdded(slug);
  if (!added) notFound();
  const { pair, inData, perfume: { notes, photo, ...p } } = added;
  return (
    <div className="wrap section">
      <h1>Corregir {p.name}</h1>
      <p className="facts"><Link href={`/perfumes/${slug}`}>Ver su ficha</Link></p>
      <section className="shelf">
        <PerfumeForm
          save={savePerfume.bind(null, slug)} houses={listHouses()} noteNames={allNoteNames()} pair={pair?.perfume}
          start={{
            house: p.house, name: p.name, gender: p.gender ?? "", concentration: p.concentration ?? "", year: String(p.year ?? ""),
            top: noteNames(notes.top), heart: noteNames(notes.heart), base: noteNames(notes.base), source: p.source,
            photo: photo?.url ?? "", photoPage: photo && photo.page !== p.source ? photo.page : "", pairUrl: pair?.url ?? "",
          }}
        />
      </section>
      <details className="shelf">
        <summary>Borrar este perfume</summary>
        <form action={removePerfume.bind(null, slug)} className="stack narrow">
          <p>
            {inData
              ? "Este perfume también viene en los archivos del sitio. Se borra lo que escribiste aquí y queda esa ficha, con sus reseñas."
              : "También se borran sus reseñas y sus videos, y sale de las colecciones de la gente."}{" "}
            No se puede deshacer.
          </p>
          <button>Borrar {p.name}</button>
        </form>
      </details>
    </div>
  );
}
