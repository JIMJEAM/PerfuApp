import sharp from "sharp";
import { MAX_PIXELS, UnreadableImageError } from "./types.ts";

/**
 * La foto derecha, a la medida pedida y sin datos ocultos, como el lugar donde se tomó. Va aparte de `look.ts` para que
 * el respaldo funcione aunque el modelo local no pueda cargarse.
 */
export const fitPhoto = (photo: Uint8Array, side: number): Promise<Buffer> =>
  sharp(photo, { limitInputPixels: MAX_PIXELS })
    .rotate().resize(side, side, { fit: "inside" }).flatten({ background: "#fff" }).toBuffer()
    .catch((cause: unknown) => {
      throw new UnreadableImageError("La foto no se puede abrir", { cause });
    });
