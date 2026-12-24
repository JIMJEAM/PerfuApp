"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { PerfumeCard } from "../server/catalog.ts";
import { SEARCH_FAILED, SuggestionOption, useActiveInView, useSuggestions } from "./suggestions.tsx";

/** Buscador con sugerencias (patrón combobox de WAI-ARIA). */
export function PerfumePicker({
  label, value, origin, onPick,
}: {
  label: string;
  value: PerfumeCard | null;
  origin?: "arabe" | "otros";
  onPick: (perfume: PerfumeCard) => void;
}) {
  const id = useId();
  const shown = value ? `${value.house} ${value.name}` : "";
  const [text, setText] = useState(shown);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const query = text === shown ? "" : text;
  const results = useSuggestions(query, open, origin);
  const items = results?.items ?? null;
  const missing = origin === "otros" ? "Ningún original se llama así. Los perfumes árabes están en Explorar." : "No está en el catálogo todavía.";
  const note = items === null ? "Buscando…" : items.length > 0 ? null : results?.failed ? SEARCH_FAILED : missing;
  const activeId = open && items?.[active] ? `${id}-${items[active].id}` : undefined;
  useActiveInView(activeId);
  /** Al teclear rápido la lista aún es la de antes: Intro no debe elegir de ahí. */
  const fresh = results?.query === query;

  useEffect(() => setText(shown), [shown]);

  useEffect(() => setActive(0), [results]);

  const pick = (perfume: PerfumeCard) => {
    setOpen(false);
    setText(`${perfume.house} ${perfume.name}`);
    onPick(perfume);
  };

  return (
    <span className="picker">
      <label htmlFor={id} className="field-label">{label}</label>
      <input
        ref={input}
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={activeId}
        autoComplete="off"
        spellCheck={false}
        placeholder="Escribe un perfume"
        value={text}
        onFocus={(e) => {
          setOpen(true);
          e.target.select();
        }}
        onBlur={() => {
          setOpen(false);
          setText(shown);
        }}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            if (items?.length) setActive((active + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length);
          } else if (e.key === "Enter" && open) {
            e.preventDefault();
            if (!fresh || !items?.[active]) return;
            pick(items[active]);
            input.current?.blur();
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && (
        <div className="picker-list">
          {note && <p className="suggestion-note">{note}</p>}
          <ul id={`${id}-list`} role="listbox" aria-label={label}>
            {items?.map((item, index) => (
              <SuggestionOption
                key={item.id} id={`${id}-${item.id}`} perfume={item} active={index === active} onPoint={() => setActive(index)}
                onPick={() => {
                  pick(item);
                  input.current?.blur();
                }}
              />
            ))}
          </ul>
        </div>
      )}
      <span className="sr-only" role="status">{open && (note ?? `${items?.length} sugerencias`)}</span>
    </span>
  );
}
