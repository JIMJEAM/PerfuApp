import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Bottle } from "@/components/bottle.tsx";
import { breadcrumbs, itemList, JsonLd } from "@/components/json-ld.tsx";
import { dupeDirectory } from "@/server/dupes.ts";
import { pageParam, percentParam, type SearchParams } from "../params.ts";

const STEPS = [40, 50, 60, 70, 80, 90];
const DEFAULT_MIN = 60;
/** Originales por página: la lista entera pasaba de 800 KB. */
const PAGE = 30;

function hrefOf(min: number, page: number): string {
  const query = new URLSearchParams();
  if (min !== DEFAULT_MIN) query.set("min", String(min));
  if (page > 1) query.set("pagina", String(page));
  return query.size ? `/dupes?${query}` : "/dupes";
}

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const params = await searchParams;
  const page = pageParam(params.pagina);
  const title = "Dupes árabes por porcentaje de parecido";
  return {
    title: page > 1 ? `${title} (página ${page})` : title,
    description: "Lista de perfumes de diseñador y nicho con sus dupes árabes de Lattafa, Armaf, Afnan y más, ordenados por porcentaje de parecido.",
    // Cada página de la lista normal es canónica de sí misma; los otros mínimos apuntan a la lista.
    alternates: { canonical: percentParam(params.min, DEFAULT_MIN) === DEFAULT_MIN ? hrefOf(DEFAULT_MIN, page) : "/dupes" },
  };
}

export default async function Dupes({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const min = percentParam(params.min, DEFAULT_MIN);
  const page = pageParam(params.pagina);
  const rows = dupeDirectory(min);
  const pages = Math.ceil(rows.length / PAGE);
  if (rows.length > 0 && page > pages) redirect(hrefOf(min, pages));
  const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  return (
    <div className="wrap section">
      <JsonLd
        graph={[
          breadcrumbs(["Inicio", "/"], ["Dupes árabes", "/dupes"]),
          ...(shown.length > 0 ? [itemList(shown.map((r) => [`${r.original.name} de ${r.original.house}`, `/perfumes/${r.original.slug}`]), (page - 1) * PAGE)] : []),
        ]}
      />
      <h1>Dupes árabes</h1>
      <nav className="segmented" aria-label="Parecido mínimo">
        {STEPS.map((step) => (
          <Link key={step} href={`/dupes?min=${step}`} aria-current={step === min ? "true" : undefined}>{step} % o más</Link>
        ))}
      </nav>
      <p className="muted">{rows.length === 1 ? "1 original tiene" : `${rows.length} originales tienen`} al menos un perfume árabe con {min} % de parecido.</p>
      <ul className="directory">
        {shown.map(({ original, matches }) => (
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
      {pages > 1 && (
        <nav className="pages" aria-label="Páginas">
          {page > 1 && <Link href={hrefOf(min, page - 1)}>Anterior</Link>}
          <span>Página {page} de {pages}</span>
          {page < pages && <Link href={hrefOf(min, page + 1)}>Siguiente</Link>}
        </nav>
      )}
    </div>
  );
}
