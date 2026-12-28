import type { Metadata } from "next";
import Link from "next/link";
import { Bottle } from "@/components/bottle.tsx";
import { dupeDirectory } from "@/server/dupes.ts";
import { percentParam, type SearchParams } from "../params.ts";

export const metadata: Metadata = {
  title: "Dupes árabes por porcentaje de parecido",
  description: "Lista de perfumes de diseñador y nicho con sus dupes árabes de Lattafa, Armaf, Afnan y más, ordenados por porcentaje de parecido.",
  alternates: { canonical: "/dupes" },
};
const STEPS = [40, 50, 60, 70, 80, 90];

export default async function Dupes({ searchParams }: { searchParams: SearchParams }) {
  const min = percentParam((await searchParams).min, 60);
  const rows = dupeDirectory(min);
  return (
    <div className="wrap section">
      <h1>Dupes árabes</h1>
      <nav className="segmented" aria-label="Parecido mínimo">
        {STEPS.map((step) => (
          <Link key={step} href={`/dupes?min=${step}`} aria-current={step === min ? "true" : undefined}>{step} % o más</Link>
        ))}
      </nav>
      <p className="muted">{rows.length === 1 ? "1 original tiene" : `${rows.length} originales tienen`} al menos un perfume árabe con {min} % de parecido.</p>
      <ul className="directory">
        {rows.map(({ original, matches }) => (
          <li key={original.id}>
            <Link href={`/?de=${original.slug}&min=${min}`} className="directory-original">
              <Bottle image={original.image} accords={original.accords} size="s" strip />
              <span><span className="house">{original.house}</span><strong>{original.name}</strong></span>
            </Link>
            <ul className="match-list">
              {matches.map((m) => (
                <li key={m.perfume.id}>
                  <Link href={`/comparar?a=${original.slug}&b=${m.perfume.slug}`}>
                    <Bottle image={m.perfume.image} accords={m.perfume.accords} size="xs" />
                    <span className="percent">{m.percent} %</span>
                    <span><strong>{m.perfume.name}</strong> <span className="muted">{m.perfume.house}</span></span>
                    {m.consensus === null && <span className="muted">Solo por notas</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
