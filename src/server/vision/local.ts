import { existsSync } from "node:fs";
import { modelPath } from "./fingerprint.ts";
import { galleryReady, mostAlike } from "./gallery.ts";
import { matchGuesses } from "./match.ts";
import type { VisionProvider } from "./types.ts";

/** Listo cuando están el modelo y las huellas de las fotos del catálogo: el servidor los deja al arrancar. */
export const localVisionReady = () => existsSync(modelPath()) && galleryReady();

/** Un parecido por debajo de `NOTHING` es casualidad; a partir de `SAME`, el mismo frasco. Medido con fotos de usuarios. */
const NOTHING = 0.45;
const SAME = 0.9;
/** Ni la foto ni la etiqueta bastan por sí solas para estar seguro: hay frascos gemelos y nombres repetidos. */
const LOOK_WEIGHT = 0.8;
const LABEL_WEIGHT = 0.9;
const LOOKS = 40;

/**
 * Compara la foto con las del catálogo y lee la etiqueta, todo en este servidor: la foto no sale de aquí. Lo que usa
 * programas nativos se carga al usarlo; si el alojamiento no puede con ellos, falla esto y no la web entera.
 */
export const localVisionProvider: VisionProvider = {
  id: "local",
  async identify({ bytes }) {
    const makesSense = (read: string) => matchGuesses([{ text: read }], 1).length > 0;
    const [fingerprint, text] = await Promise.all([
      import("./look.ts").then(({ photoFingerprint }) => photoFingerprint(bytes)),
      import("./label.ts").then(({ readLabel }) => readLabel(bytes, makesSense)).catch((error: unknown) => {
        console.error("[vision] no se pudo leer la etiqueta:", error instanceof Error ? error.message : error);
        return "";
      }),
    ]);
    const looks = mostAlike(fingerprint, LOOKS)
      .filter((m) => m.likeness > NOTHING)
      .map((m) => ({ slug: m.slug, confidence: LOOK_WEIGHT * Math.min(1, (m.likeness - NOTHING) / (SAME - NOTHING)) }));
    return text ? [...looks, { text, confidence: LABEL_WEIGHT }] : looks;
  },
};
