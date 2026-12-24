import { knownWords } from "../catalog.ts";
import { httpVisionProvider } from "./http.ts";
import { localVisionProvider, localVisionReady } from "./local.ts";
import { isPrinted, matchGuesses, type VisionCandidate } from "./match.ts";
import { openRouterProvider } from "./openrouter.ts";
import { UnreadableImageError, type VisionGuess, type VisionImage, type VisionProvider } from "./types.ts";

export const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

/** Quien mira la foto primero. Para sumar un modelo nuevo, agrega aquí su caso. */
function firstProvider(env: NodeJS.ProcessEnv): VisionProvider | null {
  switch (env.VISION_PROVIDER) {
    case "http":
      if (!env.VISION_ENDPOINT) throw new Error("VISION_PROVIDER=http necesita VISION_ENDPOINT");
      return httpVisionProvider(env.VISION_ENDPOINT, env.VISION_TOKEN);
    case "local":
      if (!localVisionReady()) throw new Error("VISION_PROVIDER=local todavía no tiene su modelo: espera a que se descargue o ejecuta npm run fotos:preparar");
      return localVisionProvider;
    case "openrouter":
      if (!env.OPENROUTER_API_KEY) throw new Error("VISION_PROVIDER=openrouter necesita OPENROUTER_API_KEY");
      return null;
    case undefined:
    case "":
      return localVisionReady() ? localVisionProvider : null;
    default:
      throw new Error(`VISION_PROVIDER desconocido: ${env.VISION_PROVIDER}`);
  }
}

/** A quién preguntar, en orden. Con la clave de OpenRouter hay respaldo para cuando el primero falla o duda. */
export function visionProviders(env: NodeJS.ProcessEnv = process.env): VisionProvider[] {
  if (env.VISION_PROVIDER === "no") return [];
  const first = firstProvider(env);
  return [...(first ? [first] : []), ...(env.OPENROUTER_API_KEY ? [openRouterProvider(env)] : [])];
}

/** Lee el cuerpo y se detiene al pasar el límite, declare lo que declare el cliente. Null si es demasiado grande. */
export async function readLimited(body: ReadableStream<Uint8Array> | null, limit: number): Promise<Uint8Array | null> {
  if (!body) return new Uint8Array();
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}

/** El tipo se decide por los primeros bytes, no por lo que declare el navegador. */
export function readImage(bytes: Uint8Array): VisionImage | null {
  const at = (offset: number, ...values: number[]) => values.every((v, i) => bytes[offset + i] === v);
  if (at(0, 0xff, 0xd8, 0xff)) return { bytes, mime: "image/jpeg" };
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return { bytes, mime: "image/png" };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { bytes, mime: "image/webp" };
  return null;
}

/** Por debajo de esto, o con otro casi igual de parecido, no se afirma nada: medido con fotos de usuarios. */
const SURE_SCORE = 70;
const SURE_LEAD = 10;

export interface PhotoAnswer {
  /** De más a menos parecido. `sure`: no hay duda razonable de que es ese. */
  candidates: (VisionCandidate & { sure: boolean })[];
  /** Lo que se entendió de la etiqueta, para poder buscarlo a mano. */
  read: string | null;
  /** Perfume que se lee en el empaque y que el catálogo no tiene. */
  missing: string | null;
}

const TIME_LIMIT = 20_000;

/** Pregunta con un plazo, aunque el modelo no sepa interrumpirse. */
function ask(provider: VisionProvider, image: VisionImage): Promise<VisionGuess[]> {
  const signal = AbortSignal.timeout(TIME_LIMIT);
  const late = new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  return Promise.race([provider.identify(image, signal), late]);
}

/**
 * Pregunta a cada modelo hasta que uno no deja dudas, y suma las pistas de todos. Solo falla si fallan todos. `may` se
 * consulta justo antes de usar cada uno.
 */
export async function identifyPerfume(
  providers: VisionProvider[], image: VisionImage, may: (provider: VisionProvider) => boolean = () => true,
): Promise<PhotoAnswer> {
  const guesses: VisionGuess[] = [];
  const failures: string[] = [];
  let answer: PhotoAnswer | undefined;
  for (const provider of providers) {
    if (!may(provider)) {
      failures.push(`${provider.id}: esta conexión llegó a su límite del día`);
      continue;
    }
    try {
      guesses.push(...(await ask(provider, image)));
    } catch (error) {
      if (error instanceof UnreadableImageError) throw error;
      failures.push(`${provider.id}: ${error instanceof Error ? error.message : error}`);
      continue;
    }
    answer = weigh(guesses);
    if (answer.candidates[0]?.sure) break;
  }
  if (!answer) throw new Error(failures.join("; ") || "no hay ningún modelo de visión");
  if (failures.length > 0) console.error("[vision]", failures.join("; "));
  return answer;
}

function weigh(guesses: VisionGuess[]): PhotoAnswer {
  const found = matchGuesses(guesses);
  const unlisted = guesses.find((g) => isPrinted(g) && matchGuesses([g], 1).length === 0);
  const lead = (found[0]?.score ?? 0) - (found[1]?.score ?? 0);
  return {
    candidates: found.map((c, i) => ({ ...c, sure: i === 0 && c.score >= SURE_SCORE && lead >= SURE_LEAD })),
    read: knownWords(guesses.map((g) => g.text ?? "").join(" ")) || null,
    missing: unlisted ? [unlisted.name, unlisted.house].filter(Boolean).join(", de ") : null,
  };
}
