import { z } from "zod";
import type { VisionProvider } from "./types.ts";

/** Muchos modelos escriben null cuando no ven algo; cuenta como ausente. */
const maybe = <T extends z.ZodType>(type: T) => type.nullish().transform((value) => value ?? undefined);

const schema = z.object({
  guesses: z
    .array(
      z.object({
        house: maybe(z.string().max(200)), name: maybe(z.string().max(200)),
        text: maybe(z.string().max(2000)), confidence: maybe(z.number().min(0).max(1)),
      }),
    )
    .max(10),
});

/** Conecta cualquier modelo que exponga HTTP: recibe la imagen en el cuerpo y responde `{ guesses: [...] }`. */
export function httpVisionProvider(endpoint: string, token?: string): VisionProvider {
  const host = new URL(endpoint).hostname;
  return {
    id: "http",
    ...(!["localhost", "127.0.0.1"].includes(host) && { sendsTo: host }),
    async identify(image, signal) {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": image.mime, ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: new Blob([image.bytes as Uint8Array<ArrayBuffer>]),
        signal,
      });
      if (!response.ok) throw new Error(`El servicio de visión respondió ${response.status}`);
      return schema.parse(await response.json()).guesses;
    },
  };
}
