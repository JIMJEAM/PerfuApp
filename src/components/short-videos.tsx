"use client";

import { useEffect, useRef, useState } from "react";
import type { StoredVideo } from "../server/videos/store.ts";

const PLATFORM: Record<StoredVideo["platform"], string> = {
  youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook",
};

/** El reproductor oficial de cada red. */
const EMBED: Record<StoredVideo["platform"], (id: string) => string> = {
  youtube: (id) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0`,
  tiktok: (id) => `https://www.tiktok.com/player/v1/${id}?autoplay=1&rel=0`,
  instagram: (id) => `https://www.instagram.com/reel/${id}/embed/`,
  facebook: (id) =>
    `https://www.facebook.com/plugins/video.php?${new URLSearchParams({
      href: `https://www.facebook.com/reel/${id}/`, show_text: "false", autoplay: "true",
    })}`,
};

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function Card({ video, onOpen }: { video: StoredVideo; onOpen: () => void }) {
  const fallback = video.platform === "youtube" ? `https://i.ytimg.com/vi/${video.externalId}/hqdefault.jpg` : null;
  const [src, setSrc] = useState(video.thumbnail);
  const image = useRef<HTMLImageElement>(null);
  // Dos avisos sobre la misma imagen solo deben avanzar un paso, o se saltaría el respaldo.
  const failed = (which: string) =>
    setSrc((current) => (current !== which ? current : which === fallback ? null : fallback));
  // YouTube responde 404 con una imagen gris de 120 px: solo se nota por el tamaño.
  const check = (img: HTMLImageElement, which: string) => {
    if (img.complete && img.naturalWidth <= 120) failed(which);
  };
  useEffect(() => {
    if (image.current && src) check(image.current, src);
  }, [src]);
  return (
    <button type="button" className="short" onClick={onOpen}>
      <span className={`short-poster short-${video.platform}`}>
        {src ? (
          // Miniaturas externas ya optimizadas por cada plataforma; next/image no aporta aquí.
          // eslint-disable-next-line @next/next/no-img-element
          <img ref={image} src={src} alt="" loading="lazy" onLoad={(e) => check(e.currentTarget, src)} onError={() => failed(src)} />
        ) : (
          <span className="short-cover">{video.title}</span>
        )}
        <span className="short-play" aria-hidden="true" />
        {video.durationS !== null && <span className="short-time">{clock(video.durationS)}</span>}
      </span>
      {src && <span className="short-title">{video.title}</span>}
      <span className="muted">{[PLATFORM[video.platform], video.channel].filter(Boolean).join(" · ")}</span>
    </button>
  );
}

export function ShortVideos({ videos }: { videos: StoredVideo[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState<number | null>(null);
  const current = index === null ? null : videos[index];

  useEffect(() => {
    if (current && !dialog.current?.open) dialog.current?.showModal();
  }, [current]);

  const move = (step: number) => setIndex((i) => (i === null ? i : (i + step + videos.length) % videos.length));

  return (
    <>
      <ul className="shorts">
        {videos.map((video, i) => (
          <li key={`${video.platform}-${video.externalId}`}>
            <Card video={video} onOpen={() => setIndex(i)} />
          </li>
        ))}
      </ul>
      <dialog
        ref={dialog}
        className="player"
        aria-label="Reproductor de videos cortos"
        onClose={() => setIndex(null)}
        onClick={(e) => e.target === dialog.current && dialog.current.close()}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowDown") move(1);
          if (e.key === "ArrowLeft" || e.key === "ArrowUp") move(-1);
        }}
      >
        {current && (
          <div className="player-body">
            <iframe
              key={current.externalId}
              src={EMBED[current.platform](current.externalId)}
              title={current.title}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
            />
            <div className="player-side">
              <p>{current.title}</p>
              <a href={current.url} target="_blank" rel="noreferrer">Abrir en {PLATFORM[current.platform]}</a>
              <div className="player-nav">
                <button type="button" onClick={() => move(-1)}>Anterior</button>
                <button type="button" onClick={() => move(1)}>Siguiente</button>
                <button type="button" onClick={() => dialog.current?.close()}>Cerrar</button>
              </div>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
