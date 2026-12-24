import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { databasePath } from "../db.ts";

/** Convierte una foto en una lista de números: dos fotos del mismo frasco dan listas parecidas. Licencia Apache 2.0. */
export const MODEL = {
  /** Con qué se hizo una huella: si cambia, `npm run fotos:preparar` las vuelve a calcular todas. */
  id: "dinov2-small+color:8",
  file: "dinov2-small.onnx",
  url: "https://huggingface.co/onnx-community/dinov2-small/resolve/8b1f705a3a7f6f062f6bdd21986c1583d3ef105d/onnx/model_quantized.onnx",
  sha256: "c179f8f7f592449c4c1bca4cd124a7538021428c5ffb89afde9503935b197efb",
  size: 384,
} as const;
/** Casillas del perfil de color: cuatro niveles de luz por nueve tonos en cada eje. */
export const LIGHTS = 4;
export const HUES = 9;
export const COLOR_SIZE = LIGHTS * HUES * HUES;
export const BLOB_SIZE = MODEL.size + COLOR_SIZE;
/** Junto a la base de datos, que es lo que sobrevive a un despliegue. */
export const modelPath = () => resolve(/* turbopackIgnore: true */ dirname(databasePath()), "models", MODEL.file);

export async function downloadModel(): Promise<void> {
  const path = modelPath();
  if (existsSync(path)) return;
  console.log("Descargando el modelo de la búsqueda por foto (24 MB)…");
  const response = await fetch(MODEL.url, { signal: AbortSignal.timeout(10 * 60_000) });
  if (!response.ok) throw new Error(`el servidor respondió ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== MODEL.sha256) throw new Error("el archivo no es el esperado");
  mkdirSync(dirname(path), { recursive: true });
  // Con otro nombre hasta que esté entero, para que un corte no deje un modelo a medias.
  const partial = `${path}.${process.pid}`;
  writeFileSync(partial, bytes);
  renameSync(partial, path);
}

/** La forma distingue un frasco de otro; el color, dos frascos iguales de la misma línea. */
export interface Fingerprint {
  shape: Float32Array;
  color: Float32Array;
}

export function unit(vector: Float32Array): Float32Array {
  const length = Math.sqrt(dot(vector, vector)) || 1;
  return vector.map((x) => x / length);
}

export function dot(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
}

/** De −127 a 127. La escala no se guarda: al leer, cada mitad vuelve a medir 1. */
function toBytes(vector: Float32Array): Int8Array {
  const top = vector.reduce((most, x) => Math.max(most, Math.abs(x)), 0) || 1;
  return Int8Array.from(vector, (x) => Math.round((x / top) * 127));
}
/** Una huella tal como se guarda: un byte por número. */
export const toBlob = ({ shape, color }: Fingerprint) => new Uint8Array(Int8Array.of(...toBytes(shape), ...toBytes(color)).buffer);
export function fromBlob(blob: Uint8Array): Fingerprint {
  if (blob.length !== BLOB_SIZE) throw new Error("Huella de otro modelo: ejecuta npm run fotos:preparar");
  const numbers = Float32Array.from(new Int8Array(blob.buffer, blob.byteOffset, blob.length));
  return { shape: unit(numbers.slice(0, MODEL.size)), color: unit(numbers.slice(MODEL.size)) };
}
