import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { breadcrumbs, itemList, JsonLd } from "@/components/json-ld.tsx";
import { PerfumeRow } from "@/components/perfume-row.tsx";
import { findDupes } from "@/server/dupes.ts";
import { getHouse, HOUSE_WORTH_LISTING, housePerfumes, type House } from "@/server/houses.ts";
import { pageParam, type SearchParams } from "../../params.ts";

type Props = { params: Promise<{ slug: string }>; searchParams: SearchParams };
const PAGE = 48;
const counted = (n: number) => (n === 1 ? "1 perfume" : `${n} perfumes`);
const hrefOf = (house: House, page: number) => (page > 1 ? `/casas/${house.slug}?pagina=${page}` : `/casas/${house.slug}`);

/** Cada original de la casa con su árabe más parecido, con el mismo mínimo que los títulos «Dupes de» de las fichas. */
const bestMatches = cache((house: House) => {
  if (house.isArab) return [];
  return housePerfumes(house.slug, house.count, 0).flatMap((original) => {
    const best = findDupes(original.id, { min: 50, limit: 1 })[0];
    return best ? [{ original, best }] : [];
  });
});
// Una sola búsqueda por petición para que título y página compartan el resultado.
const loadHouse = cache(getHouse);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const house = loadHouse((await params).slug);
  if (!house) return {};
  const page = pageParam((await searchParams).pagina);
  const dupes = bestMatches(house).length > 0;
  const title = house.isArab
    ? `Perfumes ${house.name}: notas y a qué se parecen`
    : dupes ? `Dupes árabes de ${house.name}: perfumes y parecidos` : `Perfumes ${house.name}: notas y videos`;
  return {
    title: page > 1 ? `${title} (página ${page})` : title,
    description: house.isArab
      ? `${counted(house.count)} de ${house.name} con sus notas, los originales a los que recuerdan y videos cortos en español.`
      : `${counted(house.count)} de ${house.name} con sus notas${dupes ? " y los perfumes árabes que se les parecen, por porcentaje" : " y videos cortos en español"}.`,
    alternates: { canonical: hrefOf(house, page) },
    ...(house.count < HOUSE_WORTH_LISTING && { robots: { index: false, follow: true } }),
  };
}

export default async function HousePage({ params, searchParams }: Props) {
  const house = loadHouse((await params).slug);
  if (!house) notFound();
  const page = pageParam((await searchParams).pagina);
  const pages = Math.ceil(house.count / PAGE);
  if (page > pages) redirect(hrefOf(house, pages));
  const items = housePerfumes(house.slug, PAGE, (page - 1) * PAGE);
  const matches = bestMatches(house);
  return (
    <div className="wrap section">
      <JsonLd
        graph={[
          breadcrumbs(["Casas", "/casas"], [house.name, `/casas/${house.slug}`]),
          itemList(items.map((p) => [p.name, `/perfumes/${p.slug}`]), (page - 1) * PAGE),
        ]}
      />
      <p><Link href="/casas">Todas las casas</Link></p>
      <h1>{matches.length > 0 ? `${house.name} y sus dupes árabes` : `Perfumes ${house.name}`}</h1>
      <p className="muted">{counted(house.count)} en el catálogo</p>
      {page === 1 && matches.length > 0 && (
        <section className="house-group" aria-labelledby="dupes">
          <h2 id="dupes">El árabe más parecido a cada uno</h2>
          <ul className="match-list no-bottle">
            {matches.map(({ original, best }) => (
              <li key={original.id}>
                <Link href={`/comparar?a=${original.slug}&b=${best.perfume.slug}`}>
                  <span className="percent">{best.percent} %</span>
                  <span><strong>{original.name}</strong> se parece a <strong>{best.perfume.name}</strong> <span className="muted">{best.perfume.house}</span></span>
                  {best.consensus === null && <span className="muted">Solo por notas</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="house-group" aria-labelledby="perfumes">
        <h2 id="perfumes">Sus perfumes</h2>
        <ul className="perfume-grid">{items.map((p) => <li key={p.id}><PerfumeRow perfume={p} /></li>)}</ul>
        {pages > 1 && (
          <nav className="pages" aria-label="Páginas">
            {page > 1 && <Link href={hrefOf(house, page - 1)}>Anterior</Link>}
            <span>Página {page} de {pages}</span>
            {page < pages && <Link href={hrefOf(house, page + 1)}>Siguiente</Link>}
          </nav>
        )}
      </section>
    </div>
  );
}
