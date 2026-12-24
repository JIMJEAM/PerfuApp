"use client";

import { useEffect, useState } from "react";
import type { PerfumeCard } from "../server/catalog.ts";
import { Bottle } from "./bottle.tsx";

export interface Suggestions {
  query: string;
  items: PerfumeCard[];
  total: number;
  corrected: string | null;
  /** No hubo respuesta: no es lo mismo que no encontrar nada. */
  failed?: boolean;
}

export const SEARCH_FAILED = "No se pudo buscar. Revisa tu conexión y vuelve a escribir.";

/** Perfumes para lo que se va escribiendo. Se conserva la lista anterior mientras llega la nueva. */
export function useSuggestions(query: string, enabled: boolean, origin?: "arabe" | "otros") {
  const [results, setResults] = useState<Suggestions | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: query, ...(origin ? { origen: origin } : {}) });
        const response = await fetch(`/api/search?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error(String(response.status));
        setResults({ query, ...((await response.json()) as Omit<Suggestions, "query">) });
      } catch {
        if (!controller.signal.aborted) setResults({ query, items: [], total: 0, corrected: null, failed: true });
      }
    }, 120);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, enabled, origin]);
  return results;
}

/** Una opción de la lista: el frasco, el nombre y la casa. */
export function SuggestionOption({
  id, perfume, active, onPick, onPoint,
}: {
  id: string;
  perfume: PerfumeCard;
  active: boolean;
  onPick: () => void;
  onPoint: () => void;
}) {
  return (
    <li
      id={id}
      role="option"
      aria-selected={active}
      className="suggestion"
      // Con preventDefault el campo no pierde el foco antes de elegir.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onPick}
      // Con onMouseEnter bastaba que la lista se abriera bajo un cursor quieto para cambiar la opción.
      onMouseMove={(e) => {
        if (e.movementX || e.movementY) onPoint();
      }}
    >
      <Bottle image={perfume.image} accords={perfume.accords} size="xs" />
      <span className="suggestion-text">
        <strong>{perfume.name}</strong>
        <span className="muted">{perfume.house}</span>
      </span>
    </li>
  );
}

/** Deja a la vista la opción que se alcanza con las flechas. */
export function useActiveInView(id: string | undefined) {
  useEffect(() => {
    if (id) document.getElementById(id)?.scrollIntoView({ block: "nearest" });
  }, [id]);
}
