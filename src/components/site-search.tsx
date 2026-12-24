"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import type { PerfumeCard } from "../server/catalog.ts";
import { SEARCH_FAILED, SuggestionOption, useActiveInView, useSuggestions } from "./suggestions.tsx";

/** Buscador de la cabecera: sugiere perfumes desde la primera letra. Sin JavaScript sigue siendo un formulario normal. */
export function SiteSearch() {
  const id = useId();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  /** -1: nada elegido, Intro lleva a todos los resultados. */
  const [active, setActive] = useState(-1);
  const query = text.trim();
  const results = useSuggestions(query, open && query !== "");
  const shown = open && query !== "" && results !== null && results.query !== "";
  const items = shown ? results.items : [];
  const nothing = shown && items.length === 0 ? (results.failed ? SEARCH_FAILED : `No hay nada con «${results.query}» en el catálogo.`) : null;
  const optionId = (index: number) => (index < items.length ? `${id}-${items[index]!.id}` : `${id}-todos`);
  /** La última opción es ver todos los resultados. */
  const options = items.length > 0 ? items.length + 1 : 0;
  const activeId = shown && active >= 0 && active < options ? optionId(active) : undefined;
  useActiveInView(activeId);

  const close = () => {
    setOpen(false);
    setActive(-1);
    input.current?.blur();
  };
  const go = (perfume: PerfumeCard) => {
    close();
    setText("");
    router.push(`/perfumes/${perfume.slug}`);
  };
  const seeAll = () => {
    if (!query) return;
    close();
    router.push(`/perfumes?q=${encodeURIComponent(query)}`);
  };

  return (
    <form
      action="/perfumes"
      className="site-search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        // La lista puede ser aún la de hace dos letras: solo se elige de la que corresponde a lo escrito.
        const chosen = results?.query === query ? items[active] : undefined;
        if (activeId && chosen) go(chosen);
        else seeAll();
      }}
    >
      <input
        ref={input}
        name="q"
        type="search"
        role="combobox"
        aria-label="Buscar perfumes, casas o notas"
        aria-expanded={shown}
        aria-controls={`${id}-lista`}
        aria-autocomplete="list"
        aria-activedescendant={activeId}
        placeholder="Perfume, casa o nota"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="search"
        value={text}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setActive(-1);
        }}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={(e) => {
          if ((e.key === "ArrowDown" || e.key === "ArrowUp") && options > 0) {
            e.preventDefault();
            // Una vuelta completa pasa por «nada elegido», para volver a lo escrito.
            const step = e.key === "ArrowDown" ? 1 : -1;
            setActive(((active + 1 + step + options + 1) % (options + 1)) - 1);
          } else if (e.key === "Escape" && shown) {
            e.preventDefault();
            setOpen(false);
            setActive(-1);
          }
        }}
      />
      <Link href="/foto" className="camera" aria-label="Buscar con una foto" title="Buscar con una foto">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <path d="M4 8h3l2-3h6l2 3h3v11H4z" strokeLinejoin="round" /><circle cx="12" cy="13" r="3.5" />
        </svg>
      </Link>
      {shown && (
        <div className="picker-list site-suggestions">
          {results.corrected && items.length > 0 && <p className="suggestion-note">Resultados de «{results.corrected}»</p>}
          {nothing && <p className="suggestion-note">{nothing}</p>}
          <ul id={`${id}-lista`} role="listbox" aria-label="Perfumes sugeridos">
            {items.map((item, index) => (
              <SuggestionOption
                key={item.id} id={optionId(index)} perfume={item} active={index === active}
                onPick={() => go(item)} onPoint={() => setActive(index)}
              />
            ))}
            {items.length > 0 && (
              <li
                id={`${id}-todos`} role="option" aria-selected={active === items.length} className="suggestion-all"
                onMouseDown={(e) => e.preventDefault()} onClick={seeAll}
                onMouseMove={(e) => {
                  if (e.movementX || e.movementY) setActive(items.length);
                }}
              >
                {results.total === 1 ? "Ver el resultado" : `Ver los ${results.total} resultados`}
              </li>
            )}
          </ul>
        </div>
      )}
      <span className="sr-only" role="status">
        {shown && (nothing ?? `${items.length} sugerencias`)}
      </span>
    </form>
  );
}
