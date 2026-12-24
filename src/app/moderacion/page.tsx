import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DecisionForm, Decisions } from "@/components/decisions.tsx";
import { ShortVideos } from "@/components/short-videos.tsx";
import { isModerator } from "@/server/auth.ts";
import { countWaiting, listReviews, listSuggestions, type ReviewItem, type VideoItem } from "@/server/moderation.ts";
import { moderateReview, moderateVideo } from "../actions.ts";
import { pageParam, type SearchParams } from "../params.ts";
import { currentUser } from "../session.ts";

export const metadata: Metadata = { title: "Moderación", robots: { index: false } };

const PAGE = 50;
const STATE = { espera: null, publicada: "Publicado. ", rechazada: "Rechazado. " };

type AboutItem = Pick<ReviewItem | VideoItem, "slug" | "perfume" | "house" | "username" | "seen" | "state">;

function About({ item, children }: { item: AboutItem; children?: React.ReactNode }) {
  return (
    <p className="muted">
      {STATE[item.state]}
      <Link href={`/perfumes/${item.slug}`}>{item.perfume} de {item.house}</Link>, {item.username ? `por ${item.username}` : "sin autor"},{" "}
      {new Date(item.seen).toLocaleDateString("es-MX", { dateStyle: "long" })}.{children}
    </p>
  );
}

function Reviews({ items }: { items: ReviewItem[] }) {
  return (
    <ul className="queue">
      {items.map(({ userId, perfumeId, seen, state, ...r }) => (
        <li key={`${userId}-${perfumeId}`}>
          <div>
            <p className="queue-text">{r.body}</p>
            <About item={{ ...r, state, seen }}> Aroma {r.scent}/10, duración {r.longevity}/10, estela {r.sillage}/10, calidad-precio {r.value}/10.</About>
          </div>
          <DecisionForm decide={moderateReview.bind(null, { userId, perfumeId, seen, state })} state={state} about={`la reseña de ${r.username} sobre ${r.perfume}`} />
        </li>
      ))}
    </ul>
  );
}

function Videos({ items }: { items: VideoItem[] }) {
  return (
    <ul className="queue">
      {items.map((v) => (
        <li key={v.id}>
          <div className="queue-video">
            <ShortVideos key={v.seen} videos={[{ ...v.video, origin: "comunidad" }]} />
            <div>
              <p className="queue-text">{v.video.title}</p>
              <About item={v} />
              {v.video.platform !== "youtube" && <p className="muted">Comprueba que este título sea el del video.</p>}
              {v.linked && (
                <p className="muted">También está en la ficha por otra vía: rechazarlo no lo quita. Para eso, ponlo en HIDDEN de data/videos.ts.</p>
              )}
            </div>
          </div>
          <DecisionForm decide={moderateVideo.bind(null, { id: v.id, seen: v.seen, state: v.state })} state={v.state} about={`el video «${v.video.title}» en ${v.perfume}`} />
        </li>
      ))}
    </ul>
  );
}

export default async function Moderation({ searchParams }: { searchParams: SearchParams }) {
  const user = await currentUser();
  if (!user) redirect("/entrar?volver=/moderacion");
  if (!isModerator(user)) notFound();
  const waiting = countWaiting();
  const reviews = listReviews("waiting", PAGE);
  const videos = listSuggestions("waiting", PAGE);
  const { pagina } = await searchParams;
  const page = pageParam(pagina);
  const skip = (page - 1) * PAGE;
  // Uno de más, para saber si hay otra página.
  const [oldReviews, oldVideos] = [listReviews("decided", PAGE + 1, skip), listSuggestions("decided", PAGE + 1, skip)];
  const more = Math.max(oldReviews.length, oldVideos.length) > PAGE;
  return (
    <div className="wrap section">
      <h1>Moderación</h1>
      <p className="facts">Las reseñas y los videos que envía la gente no se ven hasta que los publicas. Las puntuaciones sin texto cuentan solas.</p>
      <Decisions>
        <section className="shelf">
          <h2>Reseñas en espera <span className="muted">{waiting.reviews}</span></h2>
          {reviews.length > 0 ? <Reviews items={reviews} /> : <p className="empty">No hay reseñas por revisar.</p>}
        </section>
        <section className="shelf">
          <h2>Videos en espera <span className="muted">{waiting.videos}</span></h2>
          {videos.length > 0 ? <Videos items={videos} /> : <p className="empty">No hay videos por revisar.</p>}
        </section>
        {(page > 1 || oldReviews.length + oldVideos.length > 0) && (
          <details className="shelf" open={pagina !== undefined}>
            <summary>Ya revisado</summary>
            <Reviews items={oldReviews.slice(0, PAGE)} />
            <Videos items={oldVideos.slice(0, PAGE)} />
            {(page > 1 || more) && (
              <nav className="pages" aria-label="Páginas de lo ya revisado">
                {page > 1 && <Link href={`/moderacion?pagina=${page - 1}`}>Más reciente</Link>}
                {more && <Link href={`/moderacion?pagina=${page + 1}`}>Más antiguo</Link>}
              </nav>
            )}
          </details>
        )}
      </Decisions>
    </div>
  );
}
