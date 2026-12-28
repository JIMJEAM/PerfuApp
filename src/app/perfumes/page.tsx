import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PerfumeRow } from "@/components/perfume-row.tsx";
import { ACCORDS } from "@/core/accords.ts";
import { listNotes, searchPerfumes } from "@/server/catalog.ts";
import { many, one, oneOf, pageParam, type SearchParams } from "../params.ts";

const PAGE = 48;
const GENDERS = { M: "Hombre", F: "Mujer", U: "Unisex" } as const;
const SEASONS = { primavera: "Primavera", verano: "Verano", otono: "Otoño", invierno: "Invierno" } as const;

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const params = await searchParams;
  const page = pageParam(params.pagina);
  // Cada página de la lista completa es canónica de sí misma; las búsquedas y filtros apuntan a la lista.
  const filtered = Object.keys(params).some((key) => key !== "pagina");
  return {
    title: "Explorar perfumes",
    description: "Catálogo de perfumes árabes, de diseñador y de nicho. Filtra por nota, acorde, temporada o casa.",
    alternates: { canonical: !filtered && page > 1 ? `/perfumes?pagina=${page}` : "/perfumes" },
  };
}

export default async function Explore({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const q = one(params.q)?.slice(0, 100);
  const withNotes = many(params.nota);
  const withoutNotes = many(params.sin);
  const accord = oneOf(params.acorde, Object.keys(ACCORDS));
  const gender = oneOf(params.genero, ["M", "F", "U"] as const);
  const season = oneOf(params.temporada, ["primavera", "verano", "otono", "invierno"] as const);
  const origin = oneOf(params.origen, ["arabe", "otros"] as const);
  const page = pageParam(params.pagina);
  const { items, total, corrected } = searchPerfumes({
    q, withNotes, withoutNotes, accord, gender, season, origin, limit: PAGE, offset: (page - 1) * PAGE,
  });
  const notes = listNotes();
  const pages = Math.ceil(total / PAGE);
  const pageHref = (target: number) => {
    const next = new URLSearchParams(
      Object.entries(params).flatMap(([k, v]) => [v ?? []].flat().map((x) => [k, x] as [string, string])),
    );
    next.set("pagina", String(target));
    return `/perfumes?${next}`;
  };
  if (total > 0 && page > pages) redirect(pageHref(pages));
  const noteSelect = (name: string, label: string, selected: string[]) => (
    <div className="pair" role="group" aria-label={label}>
      <span className="field-label">{label}</span>
      {/* Dos campos bastan para combinar notas sin un selector múltiple incómodo en el móvil. */}
      {[0, 1].map((i) => (
        <select key={i} name={name} defaultValue={selected[i] ?? ""} aria-label={`${label}, opción ${i + 1}`}>
          <option value="">{i === 0 ? "Cualquiera" : "Otra más"}</option>
          {notes.map((n) => <option key={n.slug} value={n.slug}>{n.label}</option>)}
        </select>
      ))}
    </div>
  );
  const select = (name: string, label: string, value: string | undefined, options: Record<string, string>) => (
    <label className="field">
      <span className="field-label">{label}</span>
      <select name={name} defaultValue={value ?? ""}>
        <option value="">Todos</option>
        {Object.entries(options).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
  const active = withNotes.length + withoutNotes.length + [accord, gender, season, origin].filter(Boolean).length;
  return (
    <div className="wrap explore">
      <details className="filters-box">
        <summary>{active ? `Filtros (${active})` : "Filtros"}</summary>
        <form className="filters" key={JSON.stringify(params)}>
          <label className="field">
            <span className="field-label">Nombre, casa o nota</span>
            <input name="q" type="search" defaultValue={q} />
          </label>
          {noteSelect("nota", "Que lleve", withNotes)}
          {noteSelect("sin", "Que no lleve", withoutNotes)}
          {select("acorde", "Acorde principal", accord, Object.fromEntries(Object.entries(ACCORDS).map(([k, a]) => [k, a.label])))}
          {select("origen", "Casa", origin, { arabe: "Árabe", otros: "Diseñador y nicho" })}
          {select("genero", "Para", gender, GENDERS)}
          {select("temporada", "Temporada", season, SEASONS)}
          <button className="primary">Aplicar filtros</button>
          <Link href="/perfumes">Quitar filtros</Link>
        </form>
      </details>
      <div>
        <h1>{q ? `Resultados para «${corrected ?? q}»` : "Explorar perfumes"}</h1>
        {corrected && <p>No hay nada escrito «{q}». Esto es lo más parecido.</p>}
        <p className="muted">{total === 1 ? "1 perfume" : `${total} perfumes`}</p>
        {items.length === 0 ? (
          <p className="empty">Ningún perfume cumple todo eso. Quita una nota o revisa cómo está escrito el nombre.</p>
        ) : (
          <ul className="perfume-grid">{items.map((p) => <li key={p.id}><PerfumeRow perfume={p} /></li>)}</ul>
        )}
        {pages > 1 && (
          <nav className="pages" aria-label="Páginas">
            {page > 1 && <Link href={pageHref(page - 1)}>Anterior</Link>}
            <span>Página {page} de {pages}</span>
            {page < pages && <Link href={pageHref(page + 1)}>Siguiente</Link>}
          </nav>
        )}
      </div>
    </div>
  );
}
