import sharp from "sharp";
import { MAX_PIXELS, UnreadableImageError, type VisionImage } from "./types.ts";

/** Lo que manda el navegador. Suficiente para leer la letra pequeña de una etiqueta. */
const SIDE = 1600;

/**
 * La foto que ve cada modelo: derecha, no más grande de lo necesario y sin datos ocultos, como el lugar donde se tomó. Se
 * abre una sola vez porque, sin comprimir, una foto grande ocupa cientos de megas.
 */
export async function openPhoto(photo: Uint8Array): Promise<VisionImage> {
  try {
    const bytes = await sharp(photo, { limitInputPixels: MAX_PIXELS })
      .rotate().resize(SIDE, SIDE, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#fff" })
      // Sin pérdida: volver a comprimir una foto que ya venía pequeña borra letras y acierta menos.
      .png({ compressionLevel: 1 }).toBuffer();
    return { bytes, mime: "image/png" };
  } catch (cause) {
    throw new UnreadableImageError("La foto no se puede abrir", { cause });
  }
}
