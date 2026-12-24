import { knownWords } from "../catalog.ts";
import { httpVisionProvider } from "./http.ts";
import { localVisionProvider, localVisionReady } from "./local.ts";
import { isSure, isUnlisted, matchGuesses, type VisionCandidate } from "./match.ts";
import { openRouterProvider } from "./openrouter.ts";
import { LimitError, type VisionGuess, type VisionImage, type VisionProvider } from "./types.ts";

export const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

/** Quien mira la foto primero. Para sumar un modelo nuevo, agrega aquí su caso. */
function firstProvider(env: NodeJS.ProcessEnv): VisionProvider | null {
  switch (env.VISION_PROVIDER) {
    case "http":
      if (!env.VISION_ENDPOINT) throw new Error("VISION_PROVIDER=http necesita VISION_ENDPOINT");
      return httpVisionProvider(env.VISION_ENDPOINT, env.VISION_TOKEN);
    case "openrouter":
      if (!env.OPENROUTER_API_KEY) throw new Error("VISION_PROVIDER=openrouter necesita OPENROUTER_API_KEY");
      return null;
    case "local":
    case undefined:
    case "":
      return localVisionReady() ? localVisionProvider : null;
    default:
      throw new Error(`VISION_PROVIDER desconocido: ${env.VISION_PROVIDER}`);
  }
}

const told = new Set<string>();

/**
 * A quién preguntar, en orden. Con la clave de OpenRouter hay respaldo para cuando el primero falla o duda. Lo que esté
 * mal configurado se avisa una vez en el registro y se deja fuera: la página sigue con lo demás.
 */
export function visionProviders(env: NodeJS.ProcessEnv = process.env): VisionProvider[] {
  if (env.VISION_PROVIDER === "no") return [];
  return [firstProvider, (e: NodeJS.ProcessEnv) => (e.OPENROUTER_API_KEY ? openRouterProvider(e) : null)].flatMap((open) => {
    try {
      return open(env) ?? [];
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      if (!told.has(why)) console.error("[vision] mal configurada:", why);
      told.add(why);
      return [];
    }
  });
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
async function ask(provider: VisionProvider, image: VisionImage): Promise<VisionGuess[]> {
  const stop = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`tardó más de ${TIME_LIMIT / 1000} segundos`);
      stop.abort(error);
      reject(error);
    }, TIME_LIMIT);
  });
  try {
    return await Promise.race([provider.identify(image, stop.signal), late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Pregunta a cada modelo hasta que uno no deja dudas, y suma las pistas de todos. Solo falla si fallan todos. `may` se
 * consulta justo antes de usar cada uno.
 */
export async function identifyPerfume(
  providers: VisionProvider[], image: VisionImage, may: (provider: VisionProvider) => boolean = () => true,
): Promise<PhotoAnswer> {
  const { openPhoto } = await import("./photo.ts");
  const photo = await openPhoto(image.bytes);
  const guesses: VisionGuess[] = [];
  const failures: string[] = [];
  let limited = 0;
  let answer: PhotoAnswer | undefined;
  for (const provider of providers) {
    if (!may(provider)) {
      failures.push(`${provider.id}: esta conexión llegó a su límite del día`);
      limited++;
      continue;
    }
    try {
      guesses.push(...(await ask(provider, photo)));
    } catch (error) {
      failures.push(`${provider.id}: ${error instanceof Error ? error.message : error}`);
      if (error instanceof LimitError) limited++;
      continue;
    }
    answer = conclude(guesses);
    if (answer.candidates[0]?.sure) break;
  }
  if (!answer) {
    const why = failures.join("; ") || "no hay ningún modelo de visión";
    throw limited > 0 && limited === failures.length ? new LimitError(why) : new Error(why);
  }
  if (failures.length > 0) console.error("[vision]", failures.join("; "));
  return answer;
}

function conclude(guesses: VisionGuess[]): PhotoAnswer {
  const sure = isSure(guesses);
  const unlisted = guesses.find(isUnlisted);
  return {
    candidates: matchGuesses(guesses).map((c, i) => ({ ...c, sure: i === 0 && sure })),
    read: knownWords(guesses.map((g) => g.text ?? "").join(" ")) || null,
    missing: unlisted ? [unlisted.name, unlisted.house].filter(Boolean).join(", de ") : null,
  };
}
