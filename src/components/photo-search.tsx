"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { PhotoAnswer } from "../server/vision/index.ts";
import { accordNames } from "./blotter.tsx";
import { Bottle } from "./bottle.tsx";
import { PerfumeRow } from "./perfume-row.tsx";

/** De sobra para leer la etiqueta; la foto de un móvil puede pesar más de lo que admite el servidor. */
const MAX_SIDE = 1600;
/** Lo mismo que admite el servidor (`MAX_IMAGE_BYTES`). Una más grande la corta a medio envío y parecería que no hay conexión. */
const MAX_BYTES = 6 * 1024 * 1024;

/** La foto más pequeña y derecha. Si el navegador no sabe abrirla, va tal cual y decide el servidor. */
async function shrink(file: File): Promise<Blob> {
  try {
    const image = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const paint = canvas.getContext("2d");
    if (!paint) return file;
    // Sin esto, el fondo transparente de un PNG se volvería negro.
    paint.fillStyle = "#fff";
    paint.fillRect(0, 0, canvas.width, canvas.height);
    paint.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    // Volver a comprimir una foto que ya venía pequeña borra letras de la etiqueta.
    return (await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", scale < 1 ? 0.95 : 1))) ?? file;
  } catch {
    return file;
  }
}

type State = { step: "waiting" } | { step: "busy" } | { step: "failed"; error: string } | { step: "done"; answer: PhotoAnswer };

export function PhotoSearch() {
  const [preview, setPreview] = useState<string | null>(null);
  const [state, setState] = useState<State>({ step: "waiting" });
  const [over, setOver] = useState(false);
  const latest = useRef(0);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  async function identify(file: File | undefined) {
    if (!file) return;
    const turn = ++latest.current;
    // Si mientras tanto se eligió otra foto, esta respuesta ya no interesa.
    const show = (next: State) => {
      if (turn === latest.current) setState(next);
    };
    setPreview(URL.createObjectURL(file));
    show({ step: "busy" });
    try {
      const photo = await shrink(file);
      if (photo.size > MAX_BYTES) return show({ step: "failed", error: "La foto pesa más de 6 MB. Prueba con otra." });
      const response = await fetch("/api/vision/identify", { method: "POST", body: photo });
      const data = (await response.json()) as PhotoAnswer & { error?: string };
      show(response.ok ? { step: "done", answer: data } : { step: "failed", error: data.error ?? "No se pudo analizar la foto." });
    } catch {
      show({ step: "failed", error: "No hay conexión con el servidor. Intenta de nuevo." });
    }
  }

  const picker = (label: string, camera: boolean) => (
    <label className={camera ? "photo-camera" : undefined}>
      <input
        type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" {...(camera && { capture: "environment" as const })}
        onChange={(e) => {
          void identify(e.target.files?.[0]);
          // Para que elegir otra vez la misma foto también cuente.
          e.target.value = "";
        }}
      />
      {label}
    </label>
  );

  return (
    <div className="photo">
      <div
        className={`photo-drop${over ? " photo-over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void identify(e.dataTransfer.files[0]);
        }}
      >
        {preview ? <img src={preview} alt="Tu foto" /> : <p>Pon el frasco o su caja de frente, con buena luz y la etiqueta a la vista.</p>}
        <div className="photo-actions">
          {picker("Tomar foto", true)}
          {picker(preview ? "Elegir otra" : "Elegir una foto", false)}
        </div>
      </div>
      <div className="photo-answer" aria-live="polite">
        {state.step === "busy" && <p>Buscando el perfume en el catálogo…</p>}
        {state.step === "failed" && <p className="form-error">{state.error}</p>}
        {state.step === "done" && <Answer {...state.answer} />}
      </div>
    </div>
  );
}

function Answer({ candidates, read, missing }: PhotoAnswer) {
  const [first, ...others] = candidates;
  const label = read && (
    <p className="muted">
      En la etiqueta se lee «{read}». <Link href={`/perfumes?q=${encodeURIComponent(read)}`}>Buscarlo por ese texto</Link>
    </p>
  );
  const unlisted = missing && <p>En la foto parece leerse «{missing}», que todavía no está en el catálogo.</p>;
  if (!first) {
    if (unlisted) return unlisted;
    return (
      <>
        <p>No se parece a ningún perfume del catálogo. Prueba más cerca, de frente y sin reflejos.</p>
        {label}
      </>
    );
  }
  const { perfume, sure } = first;
  return (
    <>
      {unlisted}
      <h2>{sure ? "Es este" : "Lo más parecido"}</h2>
      <Link href={`/perfumes/${perfume.slug}`} className="photo-found">
        <Bottle image={perfume.image} accords={perfume.accords} size="m" strip name={`Frasco de ${perfume.name}`} />
        <span>
          <span className="muted">{perfume.house}</span>
          <strong>{perfume.name}</strong>
          <span>{accordNames(perfume.accords) || "Sin notas publicadas"}</span>
          <span className="photo-more">Ver notas, dupes y videos</span>
        </span>
      </Link>
      {others.length > 0 && (
        <>
          <h3>{sure ? "¿No es? También se parece a" : "También podría ser"}</h3>
          <ul className="perfume-grid">{others.map((c) => <li key={c.perfume.id}><PerfumeRow perfume={c.perfume} /></li>)}</ul>
        </>
      )}
      {label}
    </>
  );
}
