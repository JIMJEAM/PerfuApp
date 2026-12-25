"use client";

import Link from "next/link";
import { startTransition, useActionState, useId, useState } from "react";
import type { PerfumeFormState } from "../app/moderacion/perfumes/actions.ts";
import { editDistance, slugify } from "../core/text.ts";
import { CONCENTRATIONS } from "../core/types.ts";
import type { House } from "../server/added.ts";
import type { PerfumeCard } from "../server/catalog.ts";
import { Result } from "./forms.tsx";
import { PerfumePicker } from "./perfume-picker.tsx";

/** Lo que ya tenía escrito el perfume que se corrige. */
export interface PerfumeText {
  house: string; name: string; gender: string; concentration: string; year: string;
  top: string; heart: string; base: string; source: string; photo: string; photoPage: string; pairUrl: string;
}

const LAYERS = [["top", "Salida"], ["heart", "Corazón"], ["base", "Fondo"]] as const;
const GENDERS = [["M", "Hombre"], ["F", "Mujer"], ["U", "Unisex"]] as const;

function PhotoPreview({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <p className="form-error" role="status">Ahí no hay una foto. Copia la dirección de la imagen, no la de la página.</p>;
  return (
    <span className="bottle bottle-m">
      <img
        src={url} alt="Así se verá la foto" referrerPolicy="no-referrer" onError={() => setFailed(true)}
        // Pudo fallar antes de que React pusiera el aviso de error.
        ref={(img) => { if (img?.complete && img.naturalWidth === 0) setFailed(true); }}
      />
    </span>
  );
}

export function PerfumeForm({ save, houses, noteNames, start, pair = null }: {
  save: (prev: PerfumeFormState, form: FormData) => Promise<PerfumeFormState>;
  houses: House[];
  noteNames: string[];
  start?: PerfumeText;
  pair?: PerfumeCard | null;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(save, {});
  const [house, setHouse] = useState(start?.house ?? "");
  // Mientras se escribe, «Latt» aún no es una casa nueva.
  const [written, setWritten] = useState(house);
  const typed = slugify(written);
  const known = houses.find((h) => slugify(h.name) === typed);
  const meant = known ? undefined : houses.find((h) => typed.length > 3 && editDistance(slugify(h.name), typed, 2) <= 2);
  const [chosen, setChosen] = useState<{ house: string; origin: "arabe" | "otros" }>();
  // Lo elegido vale para esa casa: si se escribe otra, manda lo que ya se sabe de ella.
  const origin = !known?.settled && chosen?.house === typed ? chosen.origin : known && (known.isArab ? "arabe" : "otros");
  const [photo, setPhoto] = useState(start?.photo ?? "");
  const [other, setOther] = useState(pair);
  // Si la casa cambia de lado, el perfume elegido ya no sirve para comparar.
  const picked = other && origin && other.isArab !== (origin === "arabe") ? other : null;

  return (
    <form
      action={action}
      className="stack narrow"
      // Como en la reseña: si algo falla, lo escrito sigue ahí.
      onSubmit={(e) => {
        e.preventDefault();
        setWritten(house);
        const data = new FormData(e.currentTarget);
        // Con Enter dentro de «Casa», lo marcado aún es de la casa anterior.
        if (slugify(house) !== typed) for (const about of ["origin", "country"]) data.delete(about);
        startTransition(() => action(data));
      }}
    >
      <label className="field">
        <span className="field-label">Casa</span>
        <input
          name="house" list={`${id}-houses`} autoComplete="off" required maxLength={80}
          value={house} onChange={(e) => setHouse(e.target.value)} onBlur={() => setWritten(house)}
        />
      </label>
      <datalist id={`${id}-houses`}>{houses.map((h) => <option key={h.name} value={h.name} />)}</datalist>
      {typed && !known?.settled && (
        <fieldset className="new-house">
          <legend className="field-label">{known ? "Sobre esta casa" : "Esta casa es nueva en PerfuApp"}</legend>
          {meant && (
            <p>
              ¿No será {meant.name}?{" "}
              <button type="button" className="link" onClick={() => { setHouse(meant.name); setWritten(meant.name); }}>Usar {meant.name}</button>
            </p>
          )}
          {known && <p className="muted">Lo que cambies vale para todos sus perfumes.</p>}
          <label className="choice"><input type="radio" name="origin" value="arabe" required checked={origin === "arabe"} onChange={() => setChosen({ house: typed, origin: "arabe" })} /> Es árabe: sus perfumes salen como dupes</label>
          <label className="choice"><input type="radio" name="origin" value="otros" required checked={origin === "otros"} onChange={() => setChosen({ house: typed, origin: "otros" })} /> Hace originales, los que otros imitan</label>
          <label className="field">
            <span className="field-label">País (opcional)</span>
            <input key={known?.name} name="country" maxLength={60} defaultValue={known?.country ?? ""} />
          </label>
        </fieldset>
      )}
      <label className="field">
        <span className="field-label">Nombre del perfume</span>
        <input name="name" autoComplete="off" required maxLength={80} defaultValue={start?.name} />
        <span className="muted">Sin la casa, los mililitros ni «Eau de Parfum».</span>
      </label>
      <div className="trio">
        <label className="field">
          <span className="field-label">Para</span>
          <select name="gender" defaultValue={start?.gender}>
            <option value="">No lo dice</option>
            {GENDERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Concentración</span>
          <select name="concentration" defaultValue={start?.concentration}>
            <option value="">No la dice</option>
            {CONCENTRATIONS.map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Año</span>
          <input name="year" inputMode="numeric" autoComplete="off" pattern="\d{4}" title="Cuatro cifras, como 2026" defaultValue={start?.year} />
        </label>
      </div>
      <label className="field">
        <span className="field-label">Página del perfume</span>
        <input name="source" type="url" required placeholder="https://…" defaultValue={start?.source} />
        <span className="muted">De la marca o de una tienda. La ficha la cita como fuente de las notas.</span>
      </label>

      <h2>Notas</h2>
      <p>Sepáralas con comas. Puedes pegarlas en español o en inglés. De ellas sale a qué se parece.</p>
      {LAYERS.map(([layer, label]) => (
        <label key={layer} className="field">
          <span className="field-label">{label}</span>
          <textarea name={layer} rows={2} maxLength={1000} defaultValue={start?.[layer]} />
        </label>
      ))}
      <details>
        <summary>Notas que conoce la app ({noteNames.length})</summary>
        <p className="muted">{noteNames.join(", ")}.</p>
      </details>

      <h2>Foto</h2>
      <label className="field">
        <span className="field-label">Enlace de la foto (opcional)</span>
        <input name="photo" type="url" placeholder="https://…" value={photo} onChange={(e) => setPhoto(e.target.value.trim())} />
        <span className="muted">Mantén presionada la foto, o haz clic derecho, y elige «Copiar dirección de la imagen».</span>
      </label>
      {/^https:\/\/[^/\s]+\.[^/\s]+\/\S/.test(photo) && <PhotoPreview key={photo} url={photo} />}
      <label className="field">
        <span className="field-label">Página de la foto, si es otra</span>
        <input name="photoPage" type="url" placeholder="https://…" defaultValue={start?.photoPage} />
      </label>

      {origin && (
        <>
          <h2>Dupe</h2>
          <p>
            Opcional. Solo cuenta si la fuente lo llama dupe, clon o inspirado en el original. Sin fuente, el parecido sale de las notas y se
            marca «Sin confirmar».
          </p>
          <PerfumePicker
            key={origin} label={origin === "arabe" ? "Original al que imita" : "Perfume árabe que lo imita"}
            origin={origin === "arabe" ? "otros" : "arabe"} value={picked} onPick={setOther}
          />
          {picked && (
            <>
              <input type="hidden" name="pairId" value={picked.id} />
              <label className="field">
                <span className="field-label">Página o video que lo dice</span>
                <input name="pairUrl" type="url" required placeholder="https://…" defaultValue={start?.pairUrl} />
              </label>
              <button type="button" className="link" onClick={() => setOther(null)}>Quitar {picked.name}</button>
            </>
          )}
        </>
      )}

      {state.twin && !state.twin.same && (
        <label className="choice"><input type="checkbox" name="different" /> Es otro perfume, no «{state.twin.name}»</label>
      )}
      <button className="primary" disabled={pending}>{pending ? "Guardando…" : start ? "Guardar cambios" : "Agregar al catálogo"}</button>
      <Result state={state} />
      {state.twin && <Link href={`/perfumes/${state.twin.slug}`} target="_blank">Ver {state.twin.name}</Link>}
    </form>
  );
}
