import { join } from "node:path";
import sharp from "sharp";
import { createWorker, PSM, type Worker } from "tesseract.js";
import { MAX_PIXELS } from "./types.ts";

/**
 * Intentos, en orden: a 1600 px se leen las letras pequeñas y a 600 las enormes; girada, las cajas con el nombre en
 * vertical. Con más resolución solo tarda más.
 */
const TRIES = [{ side: 1600, turn: 0 }, { side: 600, turn: 0 }, { side: 1600, turn: 90 }, { side: 1600, turn: 270 }];
const MIN_CONFIDENCE = 40;
/** Los idiomas vienen con el paquete: no se descarga nada al leer. */
const LANGUAGES = join(process.cwd(), "node_modules/@tesseract.js-data/eng/4.0.0_best_int");

let reader: Promise<Worker> | undefined;

async function openReader(): Promise<Worker> {
  const worker = await createWorker("eng", 1, {
    langPath: LANGUAGES, cacheMethod: "none", gzip: true,
    // Sin esto, además de rechazar la promesa, lanza el error donde nadie puede atraparlo.
    errorHandler: () => {},
  });
  // Un frasco tiene palabras sueltas, no párrafos. Los avisos internos del lector no le sirven a nadie.
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, debug_file: "/dev/null" });
  return worker;
}

/** Las palabras que se leen en la foto. Se detiene en el primer intento cuyo texto `makesSense`; si ninguno, vacío. */
export async function readLabel(photo: Uint8Array, makesSense: (text: string) => boolean): Promise<string> {
  reader ??= openReader().catch((error: unknown) => {
    reader = undefined;
    throw error;
  });
  const worker = await reader;
  const { data: pixels, info } = await sharp(photo, { limitInputPixels: MAX_PIXELS })
    .rotate().flatten({ background: "#fff" }).greyscale().resize(1600, 1600, { fit: "inside" }).normalise()
    .raw().toBuffer({ resolveWithObject: true });
  for (const { side, turn } of TRIES) {
    const image = sharp(pixels, { raw: { width: info.width, height: info.height, channels: info.channels } });
    const text = await read(worker, await image.resize(side, side, { fit: "inside" }).rotate(turn).png().toBuffer());
    if (text && makesSense(text)) return text;
  }
  return "";
}

async function read(worker: Worker, image: Buffer): Promise<string> {
  const { data } = await worker.recognize(image, {}, { text: false, blocks: true });
  return (data.blocks ?? [])
    .flatMap((block) => block.paragraphs.flatMap((p) => p.lines.flatMap((line) => line.words)))
    .filter((word) => word.confidence >= MIN_CONFIDENCE && /[\p{L}\d]{2}/u.test(word.text))
    .map((word) => word.text)
    .join(" ");
}

/** Cierra el lector. Hace falta en programas que terminan; el servidor lo deja abierto. */
export async function closeLabelReader(): Promise<void> {
  const open = reader;
  reader = undefined;
  await (await open)?.terminate();
}
