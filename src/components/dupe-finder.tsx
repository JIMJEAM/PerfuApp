"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { PerfumeCard } from "../server/catalog.ts";
import type { DupeMatch } from "../server/dupes.ts";
import { Bottle } from "./bottle.tsx";
import { PerfumePicker } from "./perfume-picker.tsx";

export const MIN_PERCENT = 35;

export function DupeFinder({
  initial, initialMatches, initialMin,
}: {
  initial: PerfumeCard;
  initialMatches: DupeMatch[];
  initialMin: number;
}) {
  const [original, setOriginal] = useState(initial);
  const [matches, setMatches] = useState(initialMatches);
  const [min, setMinState] = useState(initialMin);
  /** El mínimo de este instante: puede moverse mientras carga otro perfume. */
  const latestMin = useRef(initialMin);
  const setMin = (percent: number) => {
    latestMin.current = percent;
    setMinState(percent);
  };
  const [status, setStatus] = useState<"listo" | "cargando" | "error">("listo");
  const request = useRef(0);

  // Con el router, y no con history: al volver atrás la página se recupera con el perfume que se eligió.
  const router = useRouter();
  const remember = (slug: string, percent: number) => router.replace(`/?de=${slug}&min=${percent}`, { scroll: false });

  async function choose(perfume: PerfumeCard) {
    const turn = ++request.current;
    setStatus("cargando");
    try {
      const response = await fetch(`/api/dupes?de=${encodeURIComponent(perfume.slug)}`);
      if (!response.ok) throw new Error(String(response.status));
      const data = (await response.json()) as { matches: DupeMatch[] };
      if (turn !== request.current) return;
      setOriginal(perfume);
      setMatches(data.matches);
      setStatus("listo");
      remember(perfume.slug, latestMin.current);
    } catch {
      if (turn === request.current) setStatus("error");
    }
  }

  const visible = matches.filter((m) => m.percent >= min);
  const hidden = matches.length - visible.length;
  const best = matches[0]?.percent;

  return (
    <section className="finder" aria-labelledby="finder-title">
      <div className="finder-ask">
        <h1 id="finder-title">Encuentra el dupe árabe de tu perfume</h1>
        <div className="finder-controls">
          <PerfumePicker label="Quiero que huela a" value={original} origin="otros" onPick={choose} />
          <div className="threshold">
            <label htmlFor="min" className="field-label">Con un parecido de al menos</label>
            <output htmlFor="min">{min} %</output>
            <input
              id="min" type="range" min={MIN_PERCENT} max={95} step={5} value={min}
              style={{ "--fill": `${((min - MIN_PERCENT) / (95 - MIN_PERCENT)) * 100}%` } as React.CSSProperties}
              onChange={(e) => setMin(Number(e.target.value))}
              onPointerUp={() => remember(original.slug, min)}
              onKeyUp={() => remember(original.slug, min)}
            />
          </div>
        </div>
      </div>

      <div className="rack" aria-busy={status === "cargando"}>
        <Link href={`/perfumes/${original.slug}`} className="hang hang-original">
          <Bottle image={original.image} accords={original.accords} size="m" strip />
          <span className="hang-label">El original</span>
          <strong>{original.name}</strong>
          <span>{original.house}</span>
        </Link>
        <ul className="hang-list" aria-live="polite">
          {visible.map((m) => (
            <li key={m.perfume.id}>
              <Link href={`/comparar?a=${original.slug}&b=${m.perfume.slug}`} className="hang">
                <Bottle image={m.perfume.image} accords={m.perfume.accords} against={original.accords} size="m" strip />
                <span className="percent">{m.percent} %</span>
                <strong>{m.perfume.name}</strong>
                <span>{m.perfume.house}</span>
                {m.consensus === null && <span className="hang-warning">Sin confirmar</span>}
              </Link>
            </li>
          ))}
          {visible.length === 0 && status !== "error" && (
            <li className="rack-empty">
              {best === undefined
                ? `Aún no hay un perfume árabe parecido a ${original.name} en el catálogo.`
                : `Ninguno llega al ${min} %. El más parecido se queda en ${best} %.`}
              {best !== undefined && (
                <button type="button" onClick={() => setMin(Math.max(MIN_PERCENT, Math.floor(best / 5) * 5))}>
                  Bajar el mínimo a {Math.max(MIN_PERCENT, Math.floor(best / 5) * 5)} %
                </button>
              )}
            </li>
          )}
          {status === "error" && (
            <li className="rack-empty" role="alert">No se pudo cargar la comparación. Elige el perfume otra vez.</li>
          )}
        </ul>
      </div>
      <p className="finder-legend">
        <span className="key key-shared" /> Acordes que comparte con el original
        <span className="key key-other" /> Lo que huele distinto
        {hidden > 0 && visible.length > 0 && <span className="finder-hidden">{hidden} más por debajo del {min} %</span>}
      </p>
    </section>
  );
}
