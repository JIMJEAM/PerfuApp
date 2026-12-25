import type { Metadata } from "next";
import Link from "next/link";
import { PerfumeForm } from "@/components/perfume-form.tsx";
import { PerfumeRow } from "@/components/perfume-row.tsx";
import { listAdded, listHouses } from "@/server/added.ts";
import { allNoteNames } from "@/server/typed-notes.ts";
import { onlyModerators } from "../../session.ts";
import { ModerationTabs } from "../tabs.tsx";
import { savePerfume } from "./actions.ts";

export const metadata: Metadata = { title: "Agregar perfumes", robots: { index: false } };

export default async function AddPerfumes() {
  await onlyModerators("/moderacion/perfumes");
  const added = listAdded();
  return (
    <div className="wrap section">
      <h1>Agregar un perfume</h1>
      <ModerationTabs current="/moderacion/perfumes" />
      <p className="facts">Sale en el sitio en cuanto lo agregas. Sus videos llegan solos cuando los canales hablen de él.</p>
      <section className="shelf"><PerfumeForm save={savePerfume.bind(null, null)} houses={listHouses()} noteNames={allNoteNames()} /></section>
      <section className="shelf">
        <h2>Agregados desde aquí <span className="muted">{added.length}</span></h2>
        {added.length === 0 ? (
          <p className="empty">Cuando agregues uno, aquí podrás corregirlo o borrarlo.</p>
        ) : (
          <ul className="perfume-grid">
            {added.map((p) => (
              <li key={p.id} className="editable">
                <PerfumeRow perfume={p} />
                <Link href={`/moderacion/perfumes/${p.slug}`} aria-label={`Corregir ${p.name}`}>Corregir</Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
