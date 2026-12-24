import type { Metadata } from "next";
import Link from "next/link";
import { Bottle } from "@/components/bottle.tsx";
import { ComparePickers } from "@/components/compare-pickers.tsx";
import { LoginPrompt, VoteForm } from "@/components/forms.tsx";
import { getPerfume, type PerfumeDetail } from "@/server/catalog.ts";
import { comparePerfumes } from "@/server/dupes.ts";
import { one, type SearchParams } from "../params.ts";
import { currentUser } from "../session.ts";

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const params = await searchParams;
  const a = getPerfume(one(params.a) ?? "");
  const b = getPerfume(one(params.b) ?? "");
  return { title: a && b ? `${a.name} vs ${b.name}: qué tanto se parecen` : "Comparar perfumes" };
}

const uniqueNotes = (p: PerfumeDetail) => [...new Map(p.notes.map((n) => [n.slug, n.label]))];

export default async function Compare({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const a = getPerfume(one(params.a) ?? "");
  const b = getPerfume(one(params.b) ?? "");
  const user = await currentUser();
  const result = a && b && a.id !== b.id ? comparePerfumes(a.id, b.id) : null;
  return (
    <div className="wrap section">
      <h1>{result && a && b ? `${a.name} y ${b.name}` : "Comparar perfumes"}</h1>
      <ComparePickers a={a} b={b} />
      {a && b && a.id === b.id && <p className="empty">Elegiste el mismo perfume dos veces. Cambia uno de los dos.</p>}
      {(!a || !b) && <p className="empty">Elige dos perfumes para ver qué comparten y en qué cambian.</p>}
      {result && a && b && (() => {
        const inA = uniqueNotes(a);
        const inB = uniqueNotes(b);
        const slugsA = new Set(inA.map(([s]) => s));
        const slugsB = new Set(inB.map(([s]) => s));
        const groups: [string, [string, string][]][] = [
          ["En los dos", inA.filter(([s]) => slugsB.has(s))],
          [`Solo en ${a.name}`, inA.filter(([s]) => !slugsB.has(s))],
          [`Solo en ${b.name}`, inB.filter(([s]) => !slugsA.has(s))],
        ];
        const silent = [a, b].filter((p) => p.notes.length === 0);
        const votable = a.isArab !== b.isArab;
        const here = `/comparar?a=${a.slug}&b=${b.slug}`;
        return (
          <>
            <div className="versus">
              <Link href={`/perfumes/${a.slug}`} className="hang">
                <Bottle image={a.image} accords={a.accords} size="m" strip /><strong>{a.name}</strong><span>{a.house}</span>
              </Link>
              <div className="versus-score">
                <p className="percent">{result.percent} %</p>
                <p>de parecido, con confianza {result.confidence}</p>
                <dl className="averages">
                  <div><dt>Notas</dt><dd><meter min={0} max={100} value={result.notes} /> {result.notes} %</dd></div>
                  <div><dt>Acordes</dt><dd><meter min={0} max={100} value={result.accords} /> {result.accords} %</dd></div>
                  {result.consensus !== null && (
                    <div><dt>{result.sources > 0 ? "Fuentes y votos" : "Votos"}</dt><dd><meter min={0} max={100} value={result.consensus} /> {result.consensus} %</dd></div>
                  )}
                </dl>
              </div>
              <Link href={`/perfumes/${b.slug}`} className="hang">
                <Bottle image={b.image} accords={b.accords} against={a.accords} size="m" strip /><strong>{b.name}</strong><span>{b.house}</span>
              </Link>
            </div>
            <p className="how">
              {silent.length > 0
                ? `No se conocen las notas de ${silent.map((p) => p.name).join(" ni de ")}, así que el porcentaje no dice cuánto se parecen. Cuentan solo las fuentes y los votos, si los hay.`
                : result.consensus === null
                ? "Nadie ha comparado este par todavía. El porcentaje sale solo de las notas y no pasa de 70 %, porque dos listas parecidas pueden oler distinto."
                : result.sources === 0
                  ? "Ninguna fuente publica este par. El porcentaje parte de las notas y se ajusta con cada voto de quien olió ambos."
                  : "El 40 % del resultado sale de comparar notas y acordes. El 60 % restante, de las fuentes que los comparan y los votos de quienes olieron ambos."}
            </p>
            <div className="note-groups">
              {groups.map(([title, notes]) => (
                <section key={title}>
                  <h2>{title}</h2>
                  {notes.length === 0 ? <p className="muted">Ninguna nota.</p> : (
                    <p>{notes.map(([slug, label]) => <Link key={slug} href={`/perfumes?nota=${slug}`} className="note">{label}</Link>)}</p>
                  )}
                </section>
              ))}
            </div>
            <div className="two">
              {result.citedBy.length > 0 && (
                <section>
                  <h2>Quién los compara</h2>
                  <ul className="plain">
                    {result.citedBy.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.name}</a></li>)}
                  </ul>
                </section>
              )}
              {votable && (
                <section>
                  <h2>Tu opinión</h2>
                  <p className="muted">{result.votes === 1 ? "1 voto" : `${result.votes} votos`} hasta ahora.</p>
                  {user ? <VoteForm key={`${a.slug}:${b.slug}`} a={a.slug} b={b.slug} start={Math.round(result.percent / 5) * 5} /> : <LoginPrompt next={here} action="votar" />}
                </section>
              )}
            </div>
          </>
        );
      })()}
    </div>
  );
}
