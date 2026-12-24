"use client";

import { useCallback, useState } from "react";
import { photoAt } from "../core/photo-url.ts";
import type { AccordWeight } from "../core/types.ts";
import { Blotter } from "./blotter.tsx";

const WIDTH = { xs: 60, s: 100, m: 150, l: 340 };

/** Foto del frasco, servida por quien la publica. Si no hay o no carga, queda solo la tira de acordes. */
export function Bottle({
  image, accords, against, size, strip = false, name = "",
}: {
  image: string | null;
  accords: AccordWeight[];
  against?: AccordWeight[];
  size: keyof typeof WIDTH;
  /** Pone la tira de acordes al lado de la foto. */
  strip?: boolean;
  /** Solo donde la foto dice algo que el texto de al lado no. */
  name?: string;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  // Si falla la miniatura queda la foto original.
  const src = image ? [photoAt(image, WIDTH[size] * 2), image].find((url) => !failed.includes(url)) : undefined;
  const fail = useCallback(() => {
    if (src) setFailed((before) => [...before, src]);
  }, [src]);
  // La foto puede fallar antes de que React ponga el aviso de error.
  const check = useCallback(
    (img: HTMLImageElement | null) => {
      if (img?.complete && img.naturalWidth === 0) fail();
    },
    [fail],
  );
  if (!src) return <Blotter accords={accords} against={against} size={size === "xs" ? "s" : size} />;
  const photo = (
    <span className={`bottle bottle-${size}`}>
      <img
        key={src}
        ref={check}
        src={src}
        alt={name}
        loading={size === "l" ? "eager" : "lazy"}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={fail}
      />
    </span>
  );
  if (!strip || accords.length === 0) return photo;
  return <span className="look">{photo}<Blotter accords={accords} against={against} size="s" /></span>;
}
