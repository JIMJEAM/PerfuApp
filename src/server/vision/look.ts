import { InferenceSession, Tensor } from "onnxruntime-node";
import sharp, { type Sharp } from "sharp";
import { colorProfile } from "./color.ts";
import { type Fingerprint, MODEL, modelPath, unit } from "./fingerprint.ts";
import { MAX_PIXELS } from "./types.ts";

const SIDE = 224;
const MEAN = [0.485, 0.456, 0.406];
const DEVIATION = [0.229, 0.224, 0.225];
const WHITE = "#fff";

// En desarrollo los módulos se recargan; el modelo ya abierto se conserva.
const store = globalThis as { __perfuappModel?: Promise<InferenceSession> | undefined };

const openModel = () =>
  (store.__perfuappModel ??= InferenceSession.create(modelPath(), { intraOpNumThreads: 2, interOpNumThreads: 1 }).catch(
    (error: unknown) => {
      store.__perfuappModel = undefined;
      throw error;
    },
  ));

async function shapeOf(square: Sharp): Promise<Float32Array> {
  const pixels = await square.removeAlpha().toColourspace("srgb").raw().toBuffer();
  const count = SIDE * SIDE;
  const input = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) input[c * count + i] = (pixels[i * 3 + c]! / 255 - MEAN[c]!) / DEVIATION[c]!;
  }
  const model = await openModel();
  const answer = await model.run({ [model.inputNames[0]!]: new Tensor("float32", input, [1, 3, SIDE, SIDE]) });
  // El primer vector resume la imagen entera; los demás describen cada zona.
  const values = answer[model.outputNames[0]!]!.data as Float32Array;
  return unit(values.slice(0, MODEL.size));
}

/** Quita el borde liso, si lo hay. */
const cropped = (image: Buffer, tolerance: number) => sharp(image).trim({ threshold: tolerance }).toBuffer().catch(() => image);
const framed = (image: Buffer) => sharp(image).resize(SIDE, SIDE, { fit: "contain", background: WHITE });

/** Huella de una foto del catálogo. */
export async function catalogFingerprint(photo: Uint8Array): Promise<Fingerprint> {
  const bottle = await cropped(await sharp(photo, { limitInputPixels: MAX_PIXELS }).flatten({ background: WHITE }).toBuffer(), 12);
  return { shape: await shapeOf(framed(bottle)), color: await colorProfile(bottle) };
}

/** La foto de una persona. La forma se mira dos veces, entera y solo el centro, porque no se sabe cuánto fondo tiene. */
export async function photoFingerprint(photo: Uint8Array): Promise<{ shapes: Float32Array[]; color: Float32Array }> {
  const image = await sharp(photo).resize(800, 800, { fit: "inside" }).toBuffer();
  const bottle = await cropped(image, 25);
  return {
    shapes: [await shapeOf(framed(bottle)), await shapeOf(sharp(image).resize(SIDE, SIDE, { fit: "cover" }))],
    color: await colorProfile(bottle),
  };
}
