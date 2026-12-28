import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { accordNames, Blotter } from "@/components/blotter.tsx";
import { Bottle } from "@/components/bottle.tsx";
import { CollectionButtons, LoginPrompt, ReviewForm, SuggestVideoForm } from "@/components/forms.tsx";
import { ShortVideos } from "@/components/short-videos.tsx";
import { ACCORDS } from "@/core/accords.ts";
import { noteCredit, photoCredit } from "@/core/credit.ts";
import type { Layer, Season } from "@/core/types.ts";
import { isAdded } from "@/server/added.ts";
import { isModerator } from "@/server/auth.ts";
import { getPerfume as loadPerfume, type PerfumeDetail } from "@/server/catalog.ts";
import { collectionStatus, getReviews, ownReview, RATING_KEYS, type RatingKey } from "@/server/community.ts";
import { findDupes } from "@/server/dupes.ts";
import { houseSlug } from "@/server/houses.ts";
import { googleShortVideosUrl, shortVideosFor } from "@/server/videos/index.ts";
import { currentUser } from "../../session.ts";

const getPerfume = cache(loadPerfume);
type Props = { params: Promise<{ slug: string }> };

const LAYERS: [Layer, string][] = [["top", "Salida"], ["heart", "Corazón"], ["base", "Fondo"]];
const GENDER = { M: "para hombre", F: "para mujer", U: "unisex" };
const SEASON = { primavera: "primavera", verano: "verano", otono: "otoño", invierno: "invierno" };
const inWords = new Intl.ListFormat("es", { type: "conjunction" });
const RATING: Record<RatingKey, string> = { scent: "Aroma", longevity: "Duración", sillage: "Estela", value: "Calidad-precio" };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const perfume = getPerfume((await params).slug);
  if (!perfume) return {};
  const full = `${perfume.name} de ${perfume.house}`;
  // Solo los originales con un árabe claramente parecido se anuncian como «dupes de».
  const top = perfume.isArab ? undefined : findDupes(perfume.id, { min: 50, limit: 1 })[0];
  return {
    title: top ? `Dupes de ${perfume.name} (${perfume.house}): árabes parecidos` : `${full}: notas, dupes y videos`,
    description: top
      ? `El árabe más parecido a ${full} es ${top.perfume.name} de ${top.perfume.house}: ${top.percent} % de parecido${top.consensus === null ? " según sus notas" : ""}. Compara notas y mira videos cortos.`
      : `${full}${perfume.accords.length > 0 ? ` huele a ${accordNames(perfume.accords).toLowerCase()}` : ""}. Mira sus notas, ${perfume.isArab ? "a qué originales se parece" : "sus dupes árabes por porcentaje"} y videos cortos.`,
    alternates: { canonical: `/perfumes/${perfume.slug}` },
  };
}

async function Videos({ perfume }: { perfume: PerfumeDetail }) {
  const videos = await shortVideosFor(perfume);
  return videos.length > 0 ? (
    <ShortVideos videos={videos} />
  ) : (
    <p className="empty">Todavía no hay videos de {perfume.name}. Envía el primero con su enlace.</p>
  );
}

export default async function PerfumePage({ params }: Props) {
  const perfume = getPerfume((await params).slug);
  if (!perfume) notFound();
  const user = await currentUser();
  const path = `/perfumes/${perfume.slug}`;
  const dupes = findDupes(perfume.id, { limit: 6 });
  const { reviews, average, count } = getReviews(perfume.id);
  const mine = user && ownReview(user.id, perfume.id);
  const inOrder = (Object.keys(SEASON) as Season[]).filter((s) => perfume.seasons.includes(s));
  const seasons = inOrder.length === 4 ? "todo el año" : inWords.format(inOrder.map((s) => SEASON[s]));
  const facts = [perfume.concentration, perfume.gender && GENDER[perfume.gender], perfume.year, perfume.country].filter(Boolean).join(", ");
  const credit = noteCredit(perfume.source);
  const site = process.env.SITE_URL || "http://localhost:3100";
  const breadcrumbs = {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Explorar perfumes", item: `${site}/perfumes` },
      { "@type": "ListItem", position: 2, name: `${perfume.name} de ${perfume.house}`, item: `${site}${path}` },
    ],
  };
  // Google da por inválido un producto sin precio ni calificación: solo se declara cuando hay reseñas.
  const product = average && {
    "@type": "Product",
    name: perfume.name,
    brand: { "@type": "Brand", name: perfume.house },
    category: "Perfume",
    ...(perfume.image && { image: perfume.image }),
    aggregateRating: { "@type": "AggregateRating", ratingValue: average.scent.toFixed(1), bestRating: 10, worstRating: 1, ratingCount: count },
  };
  const jsonLd = { "@context": "https://schema.org", "@graph": product ? [breadcrumbs, product] : [breadcrumbs] };
  return (
    <article className="wrap perfume">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <div className="perfume-top">
        <div className="perfume-strip">
          <Bottle image={perfume.image} accords={perfume.accords} size="l" name={`Frasco de ${perfume.name}`} />
          {perfume.photoPage && (
            <p className="muted credit">Foto de <a href={perfume.photoPage} target="_blank" rel="noreferrer">{photoCredit(perfume.photoPage)}</a></p>
          )}
          {perfume.accords.length > 0 && <div className="perfume-accords">
          {perfume.image && <Blotter accords={perfume.accords} size="s" />}
          <ul className="accord-list" aria-label="Acordes">
            {perfume.accords.slice(0, 7).map((a) => (
              <li key={a.id}>
                <span className="dot" style={{ background: ACCORDS[a.id]?.color }} />
                {ACCORDS[a.id]?.label} <span className="muted">{Math.round(a.weight * 100)} %</span>
              </li>
            ))}
          </ul>
          </div>}
        </div>
        <div className="perfume-main">
          <Link href={`/casas/${houseSlug(perfume.house)}`} className="house">{perfume.house}</Link>
          <h1>
            {perfume.name}
            {perfume.nameAr && <span className="arabic" lang="ar" dir="rtl">{perfume.nameAr}</span>}
          </h1>
          <p className="facts">
            {facts && `${facts[0]!.toUpperCase()}${facts.slice(1)}. `}
            {seasons && `Va bien en ${seasons}.`}
          </p>
          {user ? (
            <CollectionButtons slug={perfume.slug} current={collectionStatus(user.id, perfume.id)} />
          ) : (
            <LoginPrompt next={path} action="guardarlo en tu colección" />
          )}
          {isModerator(user) && isAdded(perfume.id) && <p><Link href={`/moderacion${path}`}>Corregir esta ficha</Link></p>}
          <h2>Notas</h2>
          <dl className="pyramid">
            {LAYERS.map(([layer, label]) => {
              const notes = perfume.notes.filter((n) => n.layer === layer);
              return notes.length === 0 ? null : (
                <div key={layer}>
                  <dt>{label}</dt>
                  <dd>{notes.map((n) => <Link key={n.slug} href={`/perfumes?nota=${n.slug}`} className="note">{n.label}</Link>)}</dd>
                </div>
              );
            })}
          </dl>
          {perfume.notes.length === 0 && (
            <p className="notice">{perfume.house} no publica las notas de este perfume, así que no se puede calcular a qué se parece.</p>
          )}
          {!perfume.notesVerified && perfume.notes.length > 0 && (
            <p className="notice">Las notas de este perfume están poco documentadas. Tómalas como aproximadas.</p>
          )}
          {credit && perfume.notes.length > 0 && (
            <p className="muted credit">
              {credit.openData ? "Notas y temporadas" : "Notas"} de <a href={perfume.source} target="_blank" rel="noreferrer">{credit.name}</a>, traducidas y
              agrupadas por PerfuApp.
              {credit.openData && <> Licencia <a href="https://creativecommons.org/licenses/by/4.0/deed.es" target="_blank" rel="noreferrer">CC BY 4.0</a>.</>}
            </p>
          )}
        </div>
      </div>

      <section className="section" aria-labelledby="videos">
        <div className="section-head">
          <h2 id="videos">Videos cortos</h2>
          <a href={googleShortVideosUrl(perfume)} target="_blank" rel="noreferrer">Ver más en Google</a>
        </div>
        <Suspense fallback={<p className="muted">Buscando videos…</p>}><Videos perfume={perfume} /></Suspense>
        {user ? <SuggestVideoForm slug={perfume.slug} /> : <LoginPrompt next={path} action="enviar un video" />}
      </section>

      <section className="section" aria-labelledby="dupes">
        <div className="section-head">
          <h2 id="dupes">{perfume.isArab ? "Originales a los que se parece" : "Dupes árabes"}</h2>
          {!perfume.isArab && <Link href={`/?de=${perfume.slug}`}>Filtrar por porcentaje</Link>}
        </div>
        {dupes.length === 0 ? (
          <p className="empty">
            {perfume.notes.length === 0 ? "Sin sus notas no hay con qué compararlo." : "Nada en el catálogo se le parece lo suficiente."}
          </p>
        ) : (
          <ul className="match-list">
            {dupes.map((m) => (
              <li key={m.perfume.id}>
                <Link href={`/comparar?a=${perfume.slug}&b=${m.perfume.slug}`}>
                  <Bottle image={m.perfume.image} accords={m.perfume.accords} size="xs" />
                  <span className="percent">{m.percent} %</span>
                  <span><strong>{m.perfume.name}</strong> <span className="muted">{m.perfume.house}</span></span>
                  <span className="muted">
                    {m.consensus === null ? "Sin confirmar, solo por notas" : `Confianza ${m.confidence}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="section reviews" aria-labelledby="resenas">
        <div>
          <h2 id="resenas">Reseñas</h2>
          {average ? (
            <dl className="averages">
              {RATING_KEYS.map((key) => (
                <div key={key}>
                  <dt>{RATING[key]}</dt>
                  <dd><meter min={0} max={10} value={average[key]} /> {average[key].toFixed(1)}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="empty">Todavía no hay reseñas. ¿Cuánto te dura y qué tanto se nota?</p>
          )}
          <ul className="review-list">
            {reviews.map((r) => (
              <li key={r.username}>
                <p>{r.body}</p>
                <p className="muted">
                  {r.username}, {new Date(r.createdAt).toLocaleDateString("es-MX", { dateStyle: "long" })}. Aroma {r.scent}/10, duración {r.longevity}/10.
                </p>
              </li>
            ))}
          </ul>
        </div>
        {user ? <ReviewForm slug={perfume.slug} mine={mine} reviewed={!isModerator(user)} /> : <LoginPrompt next={path} action="escribir una reseña" />}
      </section>
    </article>
  );
}
